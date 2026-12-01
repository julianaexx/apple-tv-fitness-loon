"""Offline shape checks for the standalone Fitness+ Loon plugin."""

import unittest

from build_fitness_plugin import RUNTIME_URL, build


class FitnessPluginTests(unittest.TestCase):
    def test_generic_plugin_shape(self):
        plugin = build()
        lines = plugin.splitlines()
        script_lines = [line for line in lines if line.startswith("http-")]

        self.assertEqual(lines[0], "#!name=Apple Fitness+ 中文字幕（DeepSeek）")
        self.assertEqual(len(script_lines), 4)
        self.assertEqual(sum(line.startswith("http-response ") for line in script_lines), 3)
        self.assertEqual(sum(line.startswith("http-request ") for line in script_lines), 1)
        self.assertIn("deepseek_key = input", plugin)
        self.assertIn("deepseek_model = input,\"deepseek-flash\"", plugin)
        self.assertIn("deepseek_wait = input,8", plugin)
        self.assertIn("hostname = play.itunes.apple.com, hls-svod.itunes.apple.com", plugin)
        self.assertEqual(plugin.count(RUNTIME_URL), 4)
        self.assertNotIn("__apple_movie", plugin)
        self.assertNotIn("__f1_", plugin)

    def test_custom_runtime_url_is_validated_and_used(self):
        url = "https://example.test/fitness.js"
        self.assertIn(url, build(url))
        with self.assertRaises(ValueError):
            build("http://example.test/fitness.js")
        with self.assertRaises(ValueError):
            build("https://example.test/fitness.js?key=secret")


if __name__ == "__main__":
    unittest.main()
