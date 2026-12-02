"""Offline checks for the generated stable Loon plugin."""

import unittest

import generate_loon as generator


class LoonGenerationTests(unittest.TestCase):
    def setUp(self):
        self.source = generator.SOURCE.read_text(encoding="utf-8-sig")
        self.metadata, self.hosts, self.rules = generator.parse_module(self.source)
        self.outputs, self.count = generator.generate()
        self.plugin = self.outputs[generator.F1_PLUGIN]

    def test_current_module_is_fully_converted(self):
        requests = [rule for rule in self.rules if rule.options["type"] == "http-request"
                    and not rule.tag.startswith("AppleTV.Series.")]
        responses = [rule for rule in self.rules if rule.options["type"] == "http-response"]
        script_path = generator.F1_RUNTIME_URL or generator.F1_RUNTIME
        lines = [line for line in self.plugin.splitlines()
                 if line.startswith("http-request") and f"script-path={script_path}," not in line]

        self.assertEqual(len(requests), 135)
        self.assertEqual(len(responses), 1)
        self.assertEqual(self.count, len(requests))
        self.assertEqual(len(lines), len(requests))
        self.assertEqual(self.plugin.count("http-response "), 1)
        self.assertEqual(self.plugin.count(f"script-path={script_path},"), 2)
        self.assertNotIn("%APPEND%", self.plugin)
        for marker in ("dts-s08", "__apple_series", "AppleTV.Series", "drive-to-survive"):
            self.assertNotIn(marker, self.plugin + self.outputs[generator.F1_RUNTIME])
        self.assertIn("21-las-vegas", self.plugin)
        self.assertIn("22-qatar", self.plugin)
        self.assertIn("italy-monza", self.plugin)
        self.assertIn("sao-paulo", self.plugin)
        self.assertIn("cdn.jsdelivr.net", self.plugin)
        self.assertIn("hostname = " + ", ".join(self.hosts), self.plugin)

        for line, rule in zip(lines, requests):
            kind, pattern, options = line.split(" ", 2)
            parsed = dict(field.split("=", 1) for field in options.split(","))
            self.assertEqual(kind, rule.options["type"])
            self.assertEqual(pattern, rule.options["pattern"])
            self.assertEqual(parsed["script-path"], generator.loon_script_url(rule.options["script-path"]))
            self.assertEqual(parsed["timeout"], rule.options["timeout"])
            self.assertEqual(parsed["tag"], rule.tag)
            self.assertEqual(parsed["enable"], "true")

    def test_generation_is_deterministic(self):
        self.assertEqual(self.outputs, generator.generate()[0])

    def test_baseline_preserves_rules_and_arguments(self):
        baseline = self.outputs[generator.F1_BASELINE_PLUGIN]
        self.assertEqual(baseline.count("script-path=" + generator.F1_BASELINE_URL + ","), 2)
        current = self.plugin.replace(generator.F1_RUNTIME_URL, generator.F1_BASELINE_URL)
        self.assertEqual(current.splitlines()[1:], baseline.splitlines()[1:])

    def test_candidate_only_replaces_the_f1_request_runtime(self):
        candidate = self.outputs[generator.F1_CANDIDATE_PLUGIN]
        self.assertEqual(candidate.count("script-path=" + generator.F1_BASELINE_URL + ","), 1)
        self.assertEqual(candidate.count("script-path=" + generator.F1_CANDIDATE_URL + ","), 1)
        self.assertEqual(candidate.replace(generator.F1_CANDIDATE_URL, generator.F1_BASELINE_URL).splitlines()[1:],
                         self.plugin.splitlines()[1:])
        runtime = self.outputs[generator.F1_CANDIDATE_RUNTIME]
        for marker in ("registerUTS", "staticSource", "uts-api", "INSERT_CATALOG"):
            self.assertNotIn(marker, runtime)
        custom = "https://example.test/f1-candidate.js"
        outputs, _ = generator.generate(None, custom)
        response = next(line for line in outputs[generator.F1_CANDIDATE_PLUGIN].splitlines()
                        if line.startswith("http-response "))
        self.assertIn("script-path=" + generator.F1_BASELINE_URL + ",", response)
        self.assertNotIn(custom, response)
        with self.assertRaises(ValueError):
            generator.generate(candidate_runtime_url=custom + "?key=secret")

    def test_remote_runtime_only_changes_f1_requests(self):
        url = "https://example.test/releases/apple-f1-deepseek.js"
        outputs, _ = generator.generate(url)
        plugin = outputs[generator.F1_PLUGIN]
        self.assertEqual(plugin.count(f"script-path={url},"), 1)
        self.assertIn(f"script-path={generator.F1_BASELINE_URL},", plugin)
        self.assertNotIn(f"script-path={generator.F1_RUNTIME},", plugin)
        self.assertEqual(outputs[generator.F1_RUNTIME], self.outputs[generator.F1_RUNTIME])
        local_outputs, _ = generator.generate(None)
        self.assertEqual(local_outputs[generator.F1_PLUGIN].count(
            f"script-path={generator.F1_RUNTIME},"), 1)
        with self.assertRaises(ValueError):
            generator.generate(url + "?key=secret")

    def test_parser_rejects_unreviewed_changes(self):
        mutations = [
            self.source.replace("timeout=30", "unknown-option=30", 1),
            self.source.replace("timeout=30", "timeout=30,timeout=60", 1),
            self.source + "\n[Rule]\nDOMAIN,example.com,DIRECT\n",
            self.source.replace("max-size=2097152", "max-size=zero"),
            self.source.replace("type=http-response", "type=cron"),
            self.source.replace(generator.UTS_TAG, "New.Response"),
            self.source.replace("%APPEND% ", ""),
            self.source.replace("/a040b1ddf317c10b5bcba97e708bce68b1d2eca7/", "/main/"),
        ]
        for text in mutations:
            with self.subTest(text=text[:80]):
                with self.assertRaises(ValueError):
                    generator.parse_module(text)


if __name__ == "__main__":
    unittest.main()
