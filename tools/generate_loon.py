"""Build the F1 Loon plugin and runtime from the pinned upstream snapshot."""

import argparse
import json
import re
import sys
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import urlsplit


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "upstream/apple-video-subtitles.sgmodule"
CATALOG = ROOT / "upstream/catalog.json"
F1_RUNTIME = "apple-f1-deepseek-vod.js"
F1_PLUGIN = "apple-video-subtitles-f1-deepseek.plugin"
F1_BASELINE_PLUGIN = "apple-video-subtitles-f1-vod-test.plugin"
F1_BASELINE_URL = (
    "https://cdn.jsdelivr.net/gh/julianaexx/apple-tv-fitness-loon@"
    "e288875183d24605a7f3a88e50ff69e35741dea3/scripts/" + F1_RUNTIME
)
F1_RUNTIME_URL = F1_BASELINE_URL
F1_CANDIDATE_PLUGIN = "apple-video-subtitles-f1-candidate.plugin"
F1_CANDIDATE_RUNTIME = "apple-f1-deepseek-vod-candidate.js"
F1_CANDIDATE_URL = (
    "https://cdn.jsdelivr.net/gh/julianaexx/apple-tv-fitness-loon@"
    "993ee25979b1d3bf03bdab98e2820784809262fb/scripts/" + F1_CANDIDATE_RUNTIME
)
UTS_TAG = "AppleTV.Movie.SafeBridgeFull.UTS.response"
# These upstream files have historically returned CDN errors during validation.
# Keep their immutable Raw GitHub URLs; use jsDelivr for the remaining scripts so
# Loon receives JavaScript content instead of Raw GitHub's text/plain response.
RAW_PATHS = {
    "payloads/surge/f1/2026/surge-formal-v9-f1-12-netherlands.js",
    "payloads/surge/f1/2026/surge-formal-v9-f1-13-spain.js",
    "payloads/surge/movies/1988-big/subtitle.js",
    "payloads/surge/movies/1995-bad-boys/subtitle.js",
    "payloads/surge/movies/2004-anchorman/manifest.js",
    "payloads/surge/movies/2009-julie-and-julia/playlist.js",
}
PINNED_URL = re.compile(
    r"https://raw\.githubusercontent\.com/rexchen1803/apple-video-subtitles/"
    r"([0-9a-f]{40})/(payloads/surge/[A-Za-z0-9_./-]+\.js)"
)


@dataclass(frozen=True)
class Rule:
    tag: str
    options: dict[str, str]


def parse_module(text: str) -> tuple[dict[str, str], list[str], list[Rule]]:
    metadata: dict[str, str] = {}
    hosts: list[str] = []
    rules: list[Rule] = []
    section = None
    seen_sections: set[str] = set()
    tags: set[str] = set()
    allowed = {"type", "pattern", "requires-body", "timeout", "script-path", "max-size"}
    required = {"type", "pattern", "requires-body", "timeout", "script-path"}

    for number, raw in enumerate(text.splitlines(), 1):
        line = raw.strip()
        if not line:
            continue
        if line.startswith("#!"):
            key, separator, value = line[2:].partition("=")
            if (not separator or key not in {"name", "desc", "author", "homepage", "date", "icon"}
                    or key in metadata):
                raise ValueError(f"line {number}: unsupported or duplicate metadata")
            metadata[key] = value
        elif line.startswith("#"):
            continue
        elif line.startswith("["):
            if line not in {"[MITM]", "[Script]"} or line in seen_sections:
                raise ValueError(f"line {number}: unsupported or duplicate section {line}")
            section = line
            seen_sections.add(line)
        elif section == "[MITM]":
            if hosts or not line.startswith("hostname = %APPEND% "):
                raise ValueError(f"line {number}: expected one appended MITM hostname list")
            hosts = [host.strip() for host in line.split("%APPEND% ", 1)[1].split(",")]
            if any(not re.fullmatch(r"(?:\*\.)?[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+", host) for host in hosts):
                raise ValueError(f"line {number}: invalid MITM host")
        elif section == "[Script]":
            tag, separator, fields = line.partition(" = ")
            if not separator or not re.fullmatch(r"[A-Za-z0-9_.-]+", tag) or tag in tags:
                raise ValueError(f"line {number}: invalid or duplicate script tag")
            options: dict[str, str] = {}
            for field in re.split(r",(?=[A-Za-z][A-Za-z0-9-]*\s*=)", fields):
                key, separator, value = field.partition("=")
                key = key.strip()
                if not separator or key not in allowed or key in options or not value:
                    raise ValueError(f"line {number}: unsupported or duplicate option {key!r}")
                options[key] = value
            if not required.issubset(options):
                raise ValueError(f"line {number}: missing script options")
            if options["type"] not in {"http-request", "http-response"}:
                raise ValueError(f"line {number}: unsupported script type")
            if options["requires-body"] not in {"0", "1"}:
                raise ValueError(f"line {number}: unsupported body setting")
            for key in ("timeout", "max-size"):
                if key in options and not re.fullmatch(r"[1-9][0-9]*", options[key]):
                    raise ValueError(f"line {number}: invalid {key}")
            if not PINNED_URL.fullmatch(options["script-path"]):
                raise ValueError(f"line {number}: script URL must pin an upstream commit")
            if options["type"] == "http-response":
                if (tag != UTS_TAG or options["requires-body"] != "1"
                        or "max-size" not in options):
                    raise ValueError(f"line {number}: new response rule needs explicit review")
            elif "max-size" in options:
                raise ValueError(f"line {number}: request max-size is not supported")
            if re.search(r"\s", options["pattern"]):
                raise ValueError(f"line {number}: whitespace in pattern is not supported")
            tags.add(tag)
            rules.append(Rule(tag, options))
        else:
            raise ValueError(f"line {number}: unexpected content")

    if not hosts or not rules or "name" not in metadata or "desc" not in metadata:
        raise ValueError("module is missing required metadata, hosts, or rules")
    if sum(rule.options["type"] == "http-response" for rule in rules) != 1:
        raise ValueError("expected exactly one UTS response rule")
    return metadata, hosts, rules


def loon_script_url(url: str) -> str:
    match = PINNED_URL.fullmatch(url)
    if not match:
        raise ValueError(f"unsupported pinned URL: {url}")
    revision, path = match.groups()
    if path in RAW_PATHS:
        return url
    return f"https://cdn.jsdelivr.net/gh/rexchen1803/apple-video-subtitles@{revision}/{path}"


def validate_runtime_url(value: str) -> str:
    parts = urlsplit(value)
    if (parts.scheme != "https" or not parts.hostname or parts.username or parts.password
            or parts.query or parts.fragment or not parts.path.endswith(".js")
            or re.search(r'[\s,"{}\\]', value)):
        raise ValueError("runtime URL must be an HTTPS JavaScript URL without credentials or query parameters")
    return value


def generate(runtime_url: str | None = F1_RUNTIME_URL,
             candidate_runtime_url: str = F1_CANDIDATE_URL) -> tuple[dict[str, str], int]:
    script_path = F1_RUNTIME
    setup = "请先导入本地脚本 " + F1_RUNTIME
    if runtime_url is not None:
        script_path = validate_runtime_url(runtime_url)
        setup = "首次加载需要联网下载脚本"
    metadata, hosts, rules = parse_module(SOURCE.read_text(encoding="utf-8-sig"))
    response = next(rule for rule in rules if rule.options["type"] == "http-response")
    request_rules = [rule for rule in rules if rule.options["type"] == "http-request"
                     and not rule.tag.startswith("AppleTV.Series.")]
    catalog = json.loads(CATALOG.read_text(encoding="utf-8"))
    decoder = (ROOT / "tools/f1_cc608.js").read_text(encoding="utf-8")
    template = (ROOT / "tools/f1_deepseek.js").read_text(encoding="utf-8")
    placeholder = "/* INSERT_CATALOG */ null"
    if template.count(placeholder) != 1:
        raise ValueError("expected one subtitle catalog placeholder")
    runtime = decoder + "\n" + template.replace(
        placeholder, json.dumps(catalog, ensure_ascii=True, separators=(",", ":"))
    )
    args = ",argument={deepseek_key,deepseek_model,deepseek_wait},enable=true"

    lines = [
        "#!name=" + metadata["name"] + "（F1 DeepSeek）",
        "#!desc=" + metadata["desc"].replace("GitHub：rexchen1803", "字幕来源：rexchen1803")
        + "。F1 回看支持 DeepSeek 补译。" + setup,
        "#!homepage=https://github.com/julianaexx/apple-tv-fitness-loon",
        "",
        "# Generated by tools/generate_loon.py. Do not edit.",
        "",
        "[Argument]",
        'deepseek_key = input,"",type=string,tag=DeepSeek API Key,desc=在 Loon 本地填写',
        'deepseek_model = input,"deepseek-flash",type=string,tag=DeepSeek 模型',
        'deepseek_wait = input,8,type=number,tag=翻译等待秒数,desc=范围 2 至 15 秒',
        "",
        "[Script]",
        f"http-response {response.options['pattern']} script-path={F1_BASELINE_URL},"
        f"requires-body=true,max-size={response.options['max-size']},timeout=2,tag=AppleTV.Subtitles.UTS{args}",
        r"http-request ^https:\/\/hls-amt\.itunes\.apple\.com\/__loon_f1_cc\/v4\/[a-f0-9]{1,8}\/(?:master\.m3u8|index\.m3u8|seg-\d{1,5}\.vtt)$ "
        f"script-path={script_path},timeout=20,tag=F1.DeepSeek.Subtitles{args}",
    ]
    for rule in request_rules:
        options = rule.options
        lines.append(
            f"{options['type']} {options['pattern']} script-path={loon_script_url(options['script-path'])},"
            f"timeout={options['timeout']},tag={rule.tag},enable=true"
        )
    lines.extend(["", "[MITM]", "hostname = " + ", ".join(dict.fromkeys(hosts)), ""])
    plugin = "\n".join(lines)
    baseline = plugin.replace(
        "（F1 DeepSeek）", "（F1 DeepSeek 4.8 回退测试版）"
    ).replace("script-path=" + script_path + ",", "script-path=" + F1_BASELINE_URL + ",")
    candidate_url = validate_runtime_url(candidate_runtime_url)
    candidate_lines = []
    for line in lines:
        if line.startswith("#!name="):
            line = line.replace("（F1 DeepSeek）", "（F1 DeepSeek 4.13 候选版）")
        elif line.startswith("http-response "):
            line = line.replace("script-path=" + script_path + ",", "script-path=" + F1_BASELINE_URL + ",")
        elif "tag=F1.DeepSeek.Subtitles," in line:
            line = line.replace("script-path=" + script_path + ",", "script-path=" + candidate_url + ",")
        candidate_lines.append(line)
    candidate_runtime = decoder + "\n" + (ROOT / "tools/f1_deepseek_candidate.js").read_text(encoding="utf-8")
    return {
        F1_PLUGIN: plugin, F1_RUNTIME: runtime, F1_BASELINE_PLUGIN: baseline,
        F1_CANDIDATE_PLUGIN: "\n".join(candidate_lines), F1_CANDIDATE_RUNTIME: candidate_runtime,
    }, len(request_rules)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="verify generated files without writing")
    parser.add_argument("--output-dir", type=Path, default=ROOT, help="root for generated loon/ and scripts/ files")
    parser.add_argument("--candidate-runtime-url", default=F1_CANDIDATE_URL,
                        help="fixed URL for the request-only candidate runtime")
    runtime = parser.add_mutually_exclusive_group()
    runtime.add_argument("--runtime-url", default=F1_RUNTIME_URL, help="HTTPS URL for F1 requests; UTS stays pinned to 4.8")
    runtime.add_argument("--local-runtime", dest="runtime_url", action="store_const", const=None,
                         help="reference a locally installed F1 runtime")
    args = parser.parse_args()
    try:
        outputs, count = generate(args.runtime_url, args.candidate_runtime_url)
        stale = []
        for name, text in outputs.items():
            target = args.output_dir / ("loon" if name.endswith(".plugin") else "scripts") / name
            if args.check:
                if not target.is_file() or target.read_bytes() != text.encode("utf-8"):
                    stale.append(name)
            else:
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_bytes(text.encode("utf-8"))
        if stale:
            raise ValueError("missing or stale generated files: " + ", ".join(stale))
        print(f"Loon: {count} request rules; {len(outputs)} files {'verified' if args.check else 'generated'}")
    except (OSError, UnicodeError, ValueError) as error:
        print(f"Loon generation failed: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
