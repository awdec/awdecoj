import pathlib
import re
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
DOCKERFILE = ROOT / "infra" / "Dockerfile.web"
FAVICON = ROOT / "apps" / "web" / "public" / "favicon.svg"


class WebDockerfileFaviconTest(unittest.TestCase):
    """MYOJ-FAVICON-0644 构建回归：仅固定 favicon.svg 权限，且必须带镜像内自检。"""

    def setUp(self) -> None:
        self.text = DOCKERFILE.read_text(encoding="utf-8")
        # 去掉续行符，便于按逻辑指令解析 Dockerfile。
        self.logical = re.sub(r"\\\n\s*", " ", self.text)
        self.copy_line = "COPY --from=build /workspace/apps/web/dist /usr/share/nginx/html"
        self.assertIn(self.copy_line, self.logical)

    def test_favicon_permission_fixed_after_copy_with_only_target_file(self) -> None:
        after_copy = self.logical.split(self.copy_line, 1)[1]
        match = re.search(
            r"RUN[^\n]*chmod\s+0644\s+/usr/share/nginx/html/favicon\.svg(?:\s|$)",
            after_copy,
        )
        self.assertIsNotNone(match, "缺少对 favicon.svg 的 0644 chmod 指令")
        chmod_calls = re.findall(r"\bchmod\s+[^\n&]+", after_copy)
        self.assertEqual(
            len(chmod_calls),
            1,
            f"复制静态资源后只允许一次针对 favicon.svg 的 chmod，实际为：{chmod_calls}",
        )

    def test_favicon_permission_asserted_during_image_build(self) -> None:
        after_copy = self.logical.split(self.copy_line, 1)[1]
        self.assertRegex(
            after_copy,
            r"test\s+\"\$\(stat -c '%a' /usr/share/nginx/html/favicon\.svg\)\"\s*=\s*\"644\"",
        )

    def test_source_favicon_exists(self) -> None:
        self.assertTrue(FAVICON.is_file(), "apps/web/public/favicon.svg 必须存在")
        self.assertGreater(FAVICON.stat().st_size, 0)


if __name__ == "__main__":
    unittest.main()
