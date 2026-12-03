#!/usr/bin/env python3
"""Headless browser integration test using only local mock services.

Requires `choreographer` (pinned in `requirements-dev.txt`) and a Chromium
binary; both are already available in the prepared Arena development image.
No live Apps Script, Sheet, Gmail, or external submission endpoint is used.
"""

import asyncio
import base64
import hashlib
import hmac
import json
import os
import shutil
import socket
import subprocess
import threading
import time
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from choreographer import Browser

ROOT = Path(__file__).resolve().parents[2]
SECRET = "browser-test-secret-that-is-definitely-longer-than-32-characters"


def free_port():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


class WebhookState:
    def __init__(self):
        self.mode = "partial"
        self.envelopes = []
        self.rows = {}
        self.lock = threading.Lock()


class MockWebhookHandler(BaseHTTPRequestHandler):
    state = None

    def log_message(self, *args):
        return

    def do_POST(self):
        length = int(self.headers.get("Content-Length", "0"))
        raw = self.rfile.read(length)
        body = json.loads(raw or b"{}")
        encoded = body.get("payload", "")
        supplied = body.get("signature", "")
        expected = base64.urlsafe_b64encode(
            hmac.new(SECRET.encode(), ("v1." + encoded).encode(), hashlib.sha256).digest()
        ).decode().rstrip("=")
        if not hmac.compare_digest(expected, supplied):
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(json.dumps({"ok": False, "stored": False, "code": "INVALID_SIGNATURE"}).encode())
            return

        padded = encoded + "=" * (-len(encoded) % 4)
        envelope = json.loads(base64.urlsafe_b64decode(padded).decode())
        with self.state.lock:
            self.state.envelopes.append(envelope)
            mode = self.state.mode

        if mode == "schema":
            payload = {"ok": False, "stored": False, "code": "SCHEMA_MISMATCH"}
        elif mode == "not-stored":
            payload = {"ok": True, "stored": False}
        else:
            with self.state.lock:
                existing = self.state.rows.get(envelope["requestId"])
                if existing and existing["payloadHash"] != envelope["data"]["payloadHash"]:
                    self.send_response(200)
                    self.send_header("Content-Type", "application/json")
                    self.end_headers()
                    self.wfile.write(json.dumps({
                        "ok": False, "stored": False, "code": "IDEMPOTENCY_CONFLICT"
                    }).encode())
                    return
                duplicate = existing is not None
                reference = existing["reference"] if existing else (
                    "CSDA-BROWSER-001" if envelope["action"] == "enrollment" else "NOTIFY-BROWSER-001"
                )
                self.state.rows.setdefault(envelope["requestId"], {
                    "reference": reference,
                    "payloadHash": envelope["data"]["payloadHash"],
                })
            payload = {
                "ok": True,
                "stored": True,
                "requestId": envelope["requestId"],
                "reference": reference,
                "duplicate": duplicate,
            }
            if envelope["action"] == "enrollment":
                payload.update({
                    "parentEmailStatus": "failed" if mode == "partial" else "sent",
                    "staffEmailStatus": "sent",
                })

        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(json.dumps(payload).encode())


def start_webhook():
    state = WebhookState()
    MockWebhookHandler.state = state
    server = ThreadingHTTPServer(("127.0.0.1", 0), MockWebhookHandler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    return server, state


def start_app(port, webhook_port, enabled=True):
    env = os.environ.copy()
    env.update({
        "PORT": str(port),
        "HOST": "127.0.0.1",
        "ALLOWED_ORIGIN": f"http://127.0.0.1:{port}",
        "CDA_APPS_SCRIPT_URL": f"http://127.0.0.1:{webhook_port}/webhook",
        "CDA_ALLOW_INSECURE_WEBHOOK": "true",
        "CDA_WEBHOOK_SECRET": SECRET,
        "CDA_PUBLIC_CONTACT_EMAIL": "registration@csda.edu.ph",
        "CDA_PRIVACY_POLICY_URL": "https://privacy.csda-course-registration.ph/notice",
        "CDA_PRIVACY_NOTICE_VERSION": "2027-01",
        "CDA_DATA_RETENTION_DAYS": "120",
        "CDA_PRIVACY_APPROVED": "true" if enabled else "false",
        "CDA_SUBMISSIONS_ENABLED": "true" if enabled else "false",
    })
    log_path = Path("/tmp") / f"homeschoolads-browser-{port}.log"
    log_file = log_path.open("w")
    process = subprocess.Popen(
        ["node", "server.js"], cwd=ROOT, env=env, stdout=log_file, stderr=subprocess.STDOUT
    )
    deadline = time.time() + 12
    url = f"http://127.0.0.1:{port}/api/config"
    while time.time() < deadline:
        if process.poll() is not None:
            log_file.flush()
            raise RuntimeError(f"local app exited early; see {log_path.read_text()}")
        try:
            with urllib.request.urlopen(url, timeout=0.5) as response:
                json.loads(response.read())
                return process, log_file, log_path
        except Exception:
            time.sleep(0.1)
    process.terminate()
    log_file.flush()
    raise RuntimeError(f"local app did not start; see {log_path.read_text()}")


def stop_app(process, log_file):
    if process and process.poll() is None:
        process.terminate()
        try:
            process.wait(timeout=5)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait(timeout=5)
    if log_file:
        log_file.close()


def chrome_path():
    bundled_libs = Path("/tmp/chrome-libs/usr/lib/x86_64-linux-gnu")
    if bundled_libs.is_dir():
        current = os.environ.get("LD_LIBRARY_PATH", "")
        os.environ["LD_LIBRARY_PATH"] = str(bundled_libs) + ((":" + current) if current else "")
    candidates = [
        os.environ.get("CHROME"),
        "/tmp/chrome/chrome-linux64/chrome",
        shutil.which("chromium"),
        shutil.which("chromium-browser"),
        shutil.which("google-chrome"),
    ]
    for candidate in candidates:
        if candidate and Path(candidate).exists():
            return candidate
    raise RuntimeError("Chromium not found; set CHROME=/path/to/chrome")


async def command(tab, method, params=None):
    return await tab.send_command(method, params or {})


async def evaluate(tab, expression):
    result = await command(tab, "Runtime.evaluate", {
        "expression": expression,
        "returnByValue": True,
        "awaitPromise": True,
        "userGesture": True,
    })
    details = result.get("result", {}).get("exceptionDetails")
    if details:
        raise RuntimeError(json.dumps(details, indent=2))
    return result["result"]["result"].get("value")


async def navigate(tab, url, wait=1.8):
    await command(tab, "Page.navigate", {"url": url})
    await asyncio.sleep(wait)


async def wait_for(tab, expression, timeout=8):
    deadline = time.time() + timeout
    last = None
    while time.time() < deadline:
        last = await evaluate(tab, expression)
        if last:
            return last
        await asyncio.sleep(0.1)
    raise AssertionError(f"timed out waiting for {expression}; last={last!r}")


FILL_ENROLLMENT = r"""
(() => {
  const set = (id, value) => {
    const element = document.getElementById(id);
    element.value = value;
    element.dispatchEvent(new Event('input', { bubbles: true }));
    element.dispatchEvent(new Event('change', { bubbles: true }));
  };
  set('f-name', 'Sample Student');
  set('f-grade', 'Grade 5');
  set('f-mode', 'Online');
  set('f-parent-name', 'Sample Guardian');
  set('f-phone', '0917 123 4567');
  set('f-parent', 'guardian@example.test');
  set('f-notes', 'Browser integration test');
  document.getElementById('f-guardian-attestation').checked = true;
  document.getElementById('f-privacy-consent').checked = true;
  document.getElementById('enroll-form').dispatchEvent(new SubmitEvent('submit', {
    bubbles: true,
    cancelable: true,
    submitter: document.querySelector('#enroll-form [type="submit"]')
  }));
  return true;
})()
"""


async def run_browser(enabled_port, disabled_port, state):
    browser = Browser(path=chrome_path(), headless=True, enable_extensions=False)
    await browser.open()
    try:
        tab = await browser.create_tab("about:blank")
        for domain in ("Page", "Runtime"):
            await command(tab, domain + ".enable")
        await command(tab, "Page.addScriptToEvaluateOnNewDocument", {"source": """
          window.__testErrors = [];
          addEventListener('error', event => __testErrors.push(String(event.message || event.error)));
          addEventListener('unhandledrejection', event => __testErrors.push(String(event.reason)));
          const NativeDate = Date;
          const fixedNow = new NativeDate('2026-12-10T10:00:00+08:00').getTime();
          window.Date = class extends NativeDate {
            constructor(...args) { super(...(args.length ? args : [fixedNow])); }
            static now() { return fixedNow; }
          };
        """})

        base = f"http://127.0.0.1:{enabled_port}"
        await navigate(tab, base + "/?splash=0#enroll")
        await wait_for(tab, "document.getElementById('enroll-form') && SUBMISSION_STATE.loaded")
        ready = await evaluate(tab, r"""
          (() => {
            const button = document.querySelector('#enroll-form [type="submit"]');
            return {
              enabled: !button.disabled,
              label: button.textContent.trim(),
              hasStudentEmail: Boolean(document.getElementById('f-email')),
              hasAttestation: Boolean(document.getElementById('f-guardian-attestation')),
              hasConsent: Boolean(document.getElementById('f-privacy-consent')),
              policy: document.querySelector('#enroll-form [data-privacy-link]').href,
              contactHref: document.querySelector('[data-contact-email]').href,
              contactText: document.querySelector('[data-contact-email-text]').textContent.trim(),
              errors: __testErrors
            };
          })()
        """)
        assert ready["enabled"], ready
        assert ready["label"] == "Send enrollment request", ready
        assert not ready["hasStudentEmail"], ready
        assert ready["hasAttestation"] and ready["hasConsent"], ready
        assert ready["policy"] == "https://privacy.csda-course-registration.ph/notice", ready
        assert ready["contactHref"] == "mailto:registration@csda.edu.ph", ready
        assert ready["contactText"] == "registration@csda.edu.ph", ready
        assert not ready["errors"], ready

        # Enrollment-window boundaries and the rendered current state. This replaces
        # the old Puppeteer-only phase harness with checks that run in this suite's
        # dependency-free local browser setup.
        phases = await evaluate(tab, r"""
          (() => {
            const at = iso => new Date(iso).getTime();
            const cal = CALENDARS[0];
            const points = [
              ['2026-11-30T23:59:59+08:00', 'upcoming', false],
              ['2026-12-01T00:00:00+08:00', 'open', true],
              ['2026-12-31T23:59:59+08:00', 'open', true],
              ['2027-01-01T00:00:00+08:00', 'notice', true],
              ['2027-01-08T00:00:00+08:00', 'late', true],
              ['2027-01-21T23:59:59+08:00', 'late', true],
              ['2027-01-22T00:00:00+08:00', 'closed', false],
              ['2027-02-26T00:00:00+08:00', 'closed', false]
            ].map(([iso, expectedPhase, expectedOpen]) => {
              const actual = termStatus(cal, at(iso));
              return { iso, expectedPhase, expectedOpen, phase:actual.phase, open:actual.open };
            });
            const first = earlyBirdFor(1);
            const second = earlyBirdFor(2);
            const clone = document.body.cloneNode(true);
            clone.querySelectorAll('script').forEach(node => node.remove());
            return {
              points,
              earlyBird: {
                term1Start:first.start,
                term1End:first.end,
                term2Start:second.start,
                term2End:second.end
              },
              expectedEarlyBird: {
                term1Start:at('2026-12-01T00:00:00+08:00'),
                term1End:at('2026-12-16T00:00:00+08:00'),
                term2Start:at('2027-01-01T00:00:00+08:00'),
                term2End:at('2027-01-16T00:00:00+08:00')
              },
              rendered: {
                badge:document.querySelector('[data-badge]').textContent.trim(),
                termAria:document.querySelector('[data-term="1"].term-row').getAttribute('aria-label'),
                cta:document.getElementById('cta-label').textContent.trim(),
                posterLive:document.querySelector('[data-badge-big="1"]').classList.contains('live')
              },
              templateLeaks:(clone.innerHTML.match(/\$\{/g) || []).length
            };
          })()
        """)
        for point in phases["points"]:
            assert point["phase"] == point["expectedPhase"], point
            assert point["open"] is point["expectedOpen"], point
        assert phases["earlyBird"] == phases["expectedEarlyBird"], phases
        assert phases["rendered"]["badge"] == "Open", phases
        assert "enrolling" in phases["rendered"]["termAria"].lower(), phases
        assert "Term 1" in phases["rendered"]["cta"] and phases["rendered"]["posterLive"], phases
        assert phases["templateLeaks"] == 0, phases

        # Interaction-state contrast and label stability using the production button classes.
        contrast = await evaluate(tab, r"""
          (() => {
            const button = document.createElement('button');
            button.id = 'state-test-button';
            button.type = 'button';
            button.className = 'btn btn-primary enroll-submit';
            button.textContent = 'Send enrollment request';
            Object.assign(button.style, { position:'fixed', left:'20px', top:'90px', zIndex:'9999' });
            document.body.appendChild(button);
            const parse = value => (value.match(/[\d.]+/g) || []).slice(0,3).map(Number);
            const luminance = rgb => {
              const parts = rgb.map(v => {
                const s = v / 255;
                return s <= .03928 ? s / 12.92 : Math.pow((s + .055) / 1.055, 2.4);
              });
              return .2126 * parts[0] + .7152 * parts[1] + .0722 * parts[2];
            };
            const snapshot = () => {
              const style = getComputedStyle(button);
              const light = luminance(parse(style.color));
              const dark = luminance(parse(style.backgroundColor));
              return {
                label: button.textContent,
                color: style.color,
                background: style.backgroundColor,
                ratio: (Math.max(light, dark) + .05) / (Math.min(light, dark) + .05),
                rect: button.getBoundingClientRect().toJSON()
              };
            };
            window.__buttonSnapshot = snapshot;
            return snapshot();
          })()
        """)
        assert contrast["ratio"] >= 4.5, contrast
        rect = contrast["rect"]
        x = rect["x"] + rect["width"] / 2
        y = rect["y"] + rect["height"] / 2
        await command(tab, "Input.dispatchMouseEvent", {"type": "mouseMoved", "x": x, "y": y})
        hovered = await evaluate(tab, "window.__buttonSnapshot()")
        assert hovered["ratio"] >= 4.5 and hovered["label"] == "Send enrollment request", hovered
        await command(tab, "Input.dispatchMouseEvent", {
            "type": "mousePressed", "x": x, "y": y, "button": "left", "clickCount": 1
        })
        active = await evaluate(tab, "window.__buttonSnapshot()")
        assert active["ratio"] >= 4.5 and active["label"] == "Send enrollment request", active
        await command(tab, "Input.dispatchMouseEvent", {
            "type": "mouseReleased", "x": x, "y": y, "button": "left", "clickCount": 1
        })
        disabled = await evaluate(tab, r"""
          (() => {
            const button = document.getElementById('state-test-button');
            button.disabled = true;
            return window.__buttonSnapshot();
          })()
        """)
        assert disabled["ratio"] >= 4.5 and disabled["label"] == "Send enrollment request", disabled
        await evaluate(tab, "document.getElementById('state-test-button').remove(); true")

        # Partial mail failure: storage still succeeds, but the email message is truthful.
        state.mode = "partial"
        await evaluate(tab, FILL_ENROLLMENT)
        try:
            await wait_for(tab, "document.getElementById('enroll-success').classList.contains('show')")
        except AssertionError as error:
            diagnostic = await evaluate(tab, r"""
              (() => ({
                errorHidden:document.getElementById('enroll-error').hidden,
                error:document.getElementById('enroll-error').textContent,
                button:document.querySelector('#enroll-form [type="submit"]').textContent,
                buttonDisabled:document.querySelector('#enroll-form [type="submit"]').disabled,
                submissionState:SUBMISSION_STATE,
                locationOrigin:location.origin,
                pageErrors:__testErrors
              }))()
            """)
            raise AssertionError(f"{error}; diagnostic={diagnostic}") from error
        saved = await evaluate(tab, r"""
          (() => ({
            success: document.getElementById('enroll-success').classList.contains('show'),
            summary: document.getElementById('enroll-summary').textContent.trim(),
            note: document.getElementById('enroll-note').textContent.trim(),
            reference: document.getElementById('enroll-ref').textContent.trim(),
            errorHidden: document.getElementById('enroll-error').hidden,
            storage: Object.fromEntries(Object.keys(localStorage).map(key => [key, localStorage.getItem(key)])),
            errors: __testErrors
          }))()
        """)
        assert saved["success"] and saved["errorHidden"], saved
        assert "no seat is reserved or confirmed" in saved["summary"].lower(), saved
        assert "safely stored" in saved["note"].lower(), saved
        assert saved["reference"] == "Reference: CSDA-BROWSER-001", saved
        serialized_storage = json.dumps(saved["storage"])
        assert "Sample Student" not in serialized_storage and "guardian@example.test" not in serialized_storage
        assert "csda_registrations" not in saved["storage"]
        assert not saved["errors"], saved

        with state.lock:
            enrollment_envelope = state.envelopes[-1]
        assert enrollment_envelope["action"] == "enrollment"
        assert "studentEmail" not in enrollment_envelope["data"]
        assert enrollment_envelope["data"]["guardianAttestation"] is True

        # Schema/storage failure must not show success.
        state.mode = "schema"
        await navigate(tab, base + "/?splash=0&case=schema#enroll")
        await wait_for(tab, "document.getElementById('enroll-form') && !document.querySelector('#enroll-form [type=submit]').disabled")
        await evaluate(tab, FILL_ENROLLMENT)
        await wait_for(tab, "!document.getElementById('enroll-error').hidden")
        failed = await evaluate(tab, r"""
          (() => ({
            success: document.getElementById('enroll-success').classList.contains('show'),
            error: document.getElementById('enroll-error').textContent.trim(),
            formVisible: getComputedStyle(document.getElementById('enroll-form')).display !== 'none'
          }))()
        """)
        assert not failed["success"] and failed["formVisible"], failed
        assert "could not be saved" in failed["error"].lower(), failed

        # Notify-me uses guardian contact + interest only and sends no child identity.
        state.mode = "success"
        await navigate(tab, base + "/?splash=0")
        await wait_for(tab, "SUBMISSION_STATE.loaded")
        await evaluate(tab, "showTerm(2); true")
        await wait_for(tab, "document.getElementById('notify-form') && !document.querySelector('#notify-form [type=submit]').disabled")
        notify_shape = await evaluate(tab, r"""
          (() => ({
            labels: [...document.querySelectorAll('#notify-form label')].map(label => label.textContent.replace(/\s+/g,' ').trim()),
            hasChildField: Boolean(document.querySelector('#notify-form [id*=student], #notify-form [id*=child]')),
            interest: document.getElementById('notify-interest').value
          }))()
        """)
        assert not notify_shape["hasChildField"], notify_shape
        assert notify_shape["interest"] == "Term 2: Digital Illustration", notify_shape
        assert all("student full name" not in label.lower() for label in notify_shape["labels"]), notify_shape
        await evaluate(tab, r"""
          (() => {
            const set = (id, value) => { const e = document.getElementById(id); e.value = value; };
            set('notify-name', 'Sample Guardian');
            set('notify-phone', '0917 123 4567');
            set('notify-email', 'guardian@example.test');
            document.getElementById('notify-privacy-consent').checked = true;
            document.getElementById('notify-form').dispatchEvent(new SubmitEvent('submit', {
              bubbles:true, cancelable:true,
              submitter:document.querySelector('#notify-form [type="submit"]')
            }));
            return true;
          })()
        """)
        await wait_for(tab, "document.getElementById('notify-success').classList.contains('show')")
        notify_success = await evaluate(tab, r"""
          (() => ({
            text: document.getElementById('notify-success').textContent.replace(/\s+/g,' ').trim(),
            ref: document.getElementById('notify-ref').textContent.trim(),
            errors: __testErrors
          }))()
        """)
        assert "no immediate email" in notify_success["text"].lower(), notify_success
        assert notify_success["ref"] == "Reference: NOTIFY-BROWSER-001", notify_success
        assert not notify_success["errors"], notify_success
        with state.lock:
            notify_envelope = state.envelopes[-1]
        assert notify_envelope["action"] == "notify"
        assert notify_envelope["data"]["interest"] == "Term 2: Digital Illustration"
        assert "studentName" not in notify_envelope["data"] and "childName" not in notify_envelope["data"]

        # A separately configured disabled environment keeps production-style forms off.
        disabled_base = f"http://127.0.0.1:{disabled_port}"
        await navigate(tab, disabled_base + "/?splash=0#enroll")
        await wait_for(tab, "document.getElementById('enroll-form') && SUBMISSION_STATE.loaded")
        gated = await evaluate(tab, r"""
          (() => {
            const button = document.querySelector('#enroll-form [type="submit"]');
            const gate = document.querySelector('#enroll-form [data-submission-gate]');
            return { disabled:button.disabled, label:button.textContent.trim(), message:gate.textContent.trim(), errors:__testErrors };
          })()
        """)
        assert gated["disabled"] and gated["label"] == "Requests not yet available", gated
        assert "disabled" in gated["message"].lower() or "approval" in gated["message"].lower(), gated
        assert not gated["errors"], gated

        print(json.dumps({
            "enrollment": "stored with truthful partial-email state",
            "schemaFailure": "remained an error",
            "notify": "guardian-only and stored",
            "productionGate": "disabled",
            "buttonContrast": {
                "default": round(contrast["ratio"], 2),
                "hover": round(hovered["ratio"], 2),
                "active": round(active["ratio"], 2),
                "disabled": round(disabled["ratio"], 2),
            },
        }, indent=2))
    finally:
        await browser.close()


async def main():
    webhook, state = start_webhook()
    app_process = app_log = disabled_process = disabled_log = None
    try:
        enabled_port = free_port()
        disabled_port = free_port()
        app_process, app_log, _ = start_app(enabled_port, webhook.server_address[1], enabled=True)
        disabled_process, disabled_log, _ = start_app(disabled_port, webhook.server_address[1], enabled=False)
        await run_browser(enabled_port, disabled_port, state)
    finally:
        stop_app(app_process, app_log)
        stop_app(disabled_process, disabled_log)
        webhook.shutdown()
        webhook.server_close()


if __name__ == "__main__":
    asyncio.run(main())
