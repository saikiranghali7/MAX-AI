from __future__ import annotations

import os
import sys
import tempfile
import unittest
from pathlib import Path

from fastapi.testclient import TestClient

BACKEND_ROOT = Path(__file__).resolve().parent.parent
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.db import init_db
from app.main import app
from app.security.policy import RiskLevel, classify_tool_risk, emergency_stop, validate_tool_args
from app.tools import file_tools, terminal_tools


class MaxBackendTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        init_db()
        cls.client = TestClient(app)

    def tearDown(self) -> None:
        emergency_stop.reset()

    def test_health_endpoint(self) -> None:
        resp = self.client.get("/api/system/health")
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertEqual(data["status"], "ok")
        self.assertFalse(data["emergency_stop"])

    def test_risk_classification_and_validation(self) -> None:
        self.assertEqual(classify_tool_risk("search_files", {}), RiskLevel.LOW)
        self.assertEqual(classify_tool_risk("organize_folder", {"dry_run": True}), RiskLevel.LOW)
        self.assertEqual(classify_tool_risk("organize_folder", {"dry_run": False}), RiskLevel.MEDIUM)
        self.assertEqual(classify_tool_risk("delete_file", {}), RiskLevel.HIGH)
        self.assertEqual(classify_tool_risk("run_git", {"subcommand": "status"}), RiskLevel.LOW)
        self.assertEqual(classify_tool_risk("run_git", {"subcommand": "push"}), RiskLevel.HIGH)

        ok_win, msg_win = validate_tool_args("delete_file", {"path": r"C:\Windows\System32\drivers"})
        self.assertFalse(ok_win)
        self.assertIn("protected", msg_win.lower())

        ok_cmd, msg_cmd = validate_tool_args("run_terminal", {"command": "rm -rf /"})
        self.assertFalse(ok_cmd)
        self.assertIn("blocked", msg_cmd.lower())

    def test_file_tools_end_to_end(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            f1 = tmp_path / "notes.txt"
            res_create = file_tools.create_file(str(f1), "hello max ai")
            self.assertTrue(res_create["success"])
            self.assertTrue(f1.exists())

            res_read = file_tools.read_document(str(f1))
            self.assertTrue(res_read["success"])
            self.assertIn("hello max ai", res_read["data"]["content"])

            # Duplicate detection
            f2 = tmp_path / "notes_copy.txt"
            res_copy = file_tools.copy_file(str(f1), str(f2))
            self.assertTrue(res_copy["success"])
            res_dup = file_tools.find_duplicates(str(tmp_path))
            self.assertTrue(res_dup["success"])
            self.assertEqual(res_dup["data"]["duplicate_groups"], 1)

            # Organize dry-run & real run
            res_dry = file_tools.organize_folder(str(tmp_path), dry_run=True)
            self.assertTrue(res_dry["success"])
            self.assertEqual(res_dry["data"]["planned_count"], 2)

            res_org = file_tools.organize_folder(str(tmp_path), dry_run=False)
            self.assertTrue(res_org["success"])
            self.assertTrue((tmp_path / "Documents" / "notes.txt").exists())

    def test_python_script_execution_tool(self) -> None:
        res = terminal_tools.run_python_script(code="print(6 * 7)")
        self.assertTrue(res["success"])
        self.assertEqual(res["data"]["exit_code"], 0)
        self.assertIn("42", res["data"]["stdout"])

    def test_memory_and_preferences_api(self) -> None:
        up = self.client.post("/api/memory", json={"key": "test_pref_key", "content": "Dark mode + concise replies", "category": "preference"})
        self.assertEqual(up.status_code, 200)
        mem_id = up.json()["memory"]["id"]

        listed = self.client.get("/api/memory")
        self.assertEqual(listed.status_code, 200)
        keys = [m["key"] for m in listed.json()["memories"]]
        self.assertIn("test_pref_key", keys)

        deleted = self.client.delete(f"/api/memory/{mem_id}")
        self.assertEqual(deleted.status_code, 200)

        prefs = self.client.get("/api/preferences")
        self.assertEqual(prefs.status_code, 200)
        self.assertIn("safety_policy", prefs.json()["preferences"])

    def test_device_pairing_and_auth(self) -> None:
        code_resp = self.client.post("/api/devices/pairing-code", json={"label": "Pixel Test"})
        self.assertEqual(code_resp.status_code, 200)
        code = code_resp.json()["pairing_code"]
        self.assertEqual(len(code), 6)

        pair_resp = self.client.post("/api/devices/pair", json={
            "pairing_code": code,
            "device_name": "Pixel 9 Test",
            "platform": "android",
        })
        self.assertEqual(pair_resp.status_code, 200)
        pair_data = pair_resp.json()
        self.assertTrue(pair_data["success"])
        dev_id = pair_data["device"]["id"]
        dev_token = pair_data["device_token"]
        self.assertTrue(dev_token.startswith("maxdev_"))

        # Verify paired token authenticates
        tools_resp = self.client.get("/api/tools", headers={"Authorization": f"Bearer {dev_token}"})
        self.assertEqual(tools_resp.status_code, 200)
        self.assertGreaterEqual(len(tools_resp.json()["tools"]), 25)

        # Clean up test device
        del_resp = self.client.delete(f"/api/devices/{dev_id}")
        self.assertEqual(del_resp.status_code, 200)

    def test_emergency_stop_blocks_tool_execution(self) -> None:
        stop_resp = self.client.post("/api/system/emergency-stop", json={"reason": "Unit test safety check"})
        self.assertEqual(stop_resp.status_code, 200)
        self.assertTrue(stop_resp.json()["stopped"])

        tool_resp = self.client.post("/api/tools/execute", json={"tool_name": "get_system_metrics", "args": {}})
        self.assertEqual(tool_resp.status_code, 200)
        self.assertFalse(tool_resp.json()["success"])
        self.assertIn("emergency stop", tool_resp.json()["error"].lower())

        reset_resp = self.client.post("/api/system/reset-stop")
        self.assertEqual(reset_resp.status_code, 200)
        self.assertFalse(reset_resp.json()["stopped"])

        # After reset, get_system_metrics works
        ok_resp = self.client.post("/api/tools/execute", json={"tool_name": "get_system_metrics", "args": {}})
        self.assertEqual(ok_resp.status_code, 200)
        self.assertTrue(ok_resp.json()["success"])

    def test_high_risk_direct_tool_requires_confirmation(self) -> None:
        resp = self.client.post("/api/tools/execute", json={
            "tool_name": "delete_file",
            "args": {"path": "nonexistent_test_file.txt"},
            "confirmed": False,
        })
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertFalse(data["success"])
        self.assertTrue(data["confirmation_required"])
        self.assertEqual(data["risk_level"], "HIGH")

    def test_websocket_connection(self) -> None:
        with self.client.websocket_connect("/ws?client=web") as ws:
            hello = ws.receive_json()
            self.assertEqual(hello["event"], "connected")
            ws.send_json({"type": "ping"})
            pong = ws.receive_json()
            self.assertEqual(pong["event"], "pong")

    def test_file_upload_json_base64(self) -> None:
        import base64
        encoded = base64.b64encode(b"print('hello upload')").decode("ascii")
        resp = self.client.post("/api/files/upload", json={"filename": "hello.py", "content_base64": encoded})
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertTrue(data["success"])
        self.assertEqual(data["filename"], "hello.py")
        self.assertIn("hello upload", data["text_preview"])
        # Clean up uploaded file
        Path(data["stored_path"]).unlink(missing_ok=True)

    def test_agent_task_execution_via_chat(self) -> None:
        resp = self.client.post("/api/chat", json={"message": "Check my system status and battery", "source": "web"})
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertTrue(data["success"])
        self.assertIsNotNone(data["task"])
        self.assertEqual(data["task"]["status"], "completed")
        self.assertGreaterEqual(len(data["task"]["steps"]), 1)
        self.assertTrue(data["task"]["steps"][0]["verified"])

    def test_conversations_and_automations_crud(self) -> None:
        c_resp = self.client.post("/api/conversations", json={"title": "Test Thread"})
        self.assertEqual(c_resp.status_code, 200)
        cid = c_resp.json()["id"]

        r_resp = self.client.patch(f"/api/conversations/{cid}", json={"title": "Renamed Thread"})
        self.assertEqual(r_resp.status_code, 200)
        self.assertEqual(r_resp.json()["title"], "Renamed Thread")

        g_resp = self.client.get(f"/api/conversations/{cid}")
        self.assertEqual(g_resp.status_code, 200)
        self.assertEqual(g_resp.json()["title"], "Renamed Thread")

        d_resp = self.client.delete(f"/api/conversations/{cid}")
        self.assertEqual(d_resp.status_code, 200)

        # Automations list & create/delete
        a_list = self.client.get("/api/automations")
        self.assertEqual(a_list.status_code, 200)
        self.assertGreaterEqual(len(a_list.json()["automations"]), 5)

        a_create = self.client.post("/api/automations", json={
            "name": "Temp Test Auto",
            "description": "Checks system status",
            "category": "system",
            "command_template": "Check my system status",
        })
        self.assertEqual(a_create.status_code, 200)
        aid = a_create.json()["automation"]["id"]
        self.assertEqual(self.client.delete(f"/api/automations/{aid}").status_code, 200)

    def test_desktop_tools_and_browser_captcha_guard(self) -> None:
        from app.tools import browser_tools, desktop_tools

        shot = desktop_tools.capture_screenshot("unit_test_shot.png")
        self.assertTrue(shot["success"])
        shot_path = Path(shot["data"]["path"])
        self.assertTrue(shot_path.exists())
        shot_path.unlink(missing_ok=True)

        wins = desktop_tools.list_windows()
        self.assertTrue(wins["success"])
        self.assertIsInstance(wins["data"]["windows"], list)

        gate = browser_tools._detect_captcha_or_gate("Security Check", "Please verify you are human via reCAPTCHA")
        self.assertIsNotNone(gate)
        clean = browser_tools._detect_captcha_or_gate("Example Domain", "This domain is for use in illustrative examples.")
        self.assertIsNone(clean)

        bad_app = desktop_tools.open_app("nonexistent_fake_app_9999")
        self.assertFalse(bad_app["success"])
        self.assertEqual(desktop_tools.WEB_APP_URLS["youtube"], "https://www.youtube.com")

    def test_integrations_and_voice_catalog(self) -> None:
        i_resp = self.client.get("/api/system/integrations")
        self.assertEqual(i_resp.status_code, 200)
        self.assertIn("windows_agent", i_resp.json()["integrations"])

        v_resp = self.client.get("/api/voice/voices")
        self.assertEqual(v_resp.status_code, 200)
        self.assertGreaterEqual(len(v_resp.json()["voices"]), 4)


if __name__ == "__main__":
    unittest.main()
