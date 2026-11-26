import { useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { CheckCircle2, FileArchive, Plus, Trash2, Upload } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SampleBlock } from "@/features/problems/sample-block";
import type { SampleCase } from "@/features/problems/types";
import { cn } from "@/lib/utils";
import {
  activateAdminProblemTestSet,
  uploadAdminProblemTestSetCases,
  uploadAdminProblemTestSetZIP,
} from "./api";
import type { AdminTestSet, CheckerType, UploadInlineTestCase } from "./types";

export interface TestSetManagerProps {
  problemId: number;
  activeTestsetId: string | null;
  testSets: AdminTestSet[];
  samples: SampleCase[];
  onUpdated: () => Promise<void> | void;
}

export function TestSetManager({
  problemId,
  activeTestsetId,
  testSets,
  samples,
  onUpdated,
}: TestSetManagerProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [selectedSetId, setSelectedSetId] = useState<string | null>(
    activeTestsetId ?? testSets[0]?.id ?? null,
  );
  const [sampleOrdinalsDraft, setSampleOrdinalsDraft] = useState<Record<string, number[]>>({});
  const [checkerTypeDraft, setCheckerTypeDraft] = useState<CheckerType | null>(null);
  const [absEpsDraft, setAbsEpsDraft] = useState<string | null>(null);
  const [relEpsDraft, setRelEpsDraft] = useState<string | null>(null);
  const [uploadSampleInput, setUploadSampleInput] = useState("1");
  const [inlineCases, setInlineCases] = useState<UploadInlineTestCase[]>(() =>
    samples.length > 0
      ? samples.map((s) => ({ input: s.input, output: s.output, isSample: true }))
      : [{ input: "1 2\n", output: "3\n", isSample: true }],
  );
  const [feedback, setFeedback] = useState<string | null>(null);

  const inspectedSet =
    testSets.find((ts) => ts.id === selectedSetId) ??
    testSets.find((ts) => ts.id === activeTestsetId) ??
    testSets[0] ??
    null;

  const effectiveCheckerType: CheckerType =
    checkerTypeDraft ?? (inspectedSet?.checkerType === "float_eps" ? "float_eps" : "standard");
  const effectiveAbsEps = absEpsDraft ?? String(inspectedSet?.checkerConfig.absEps || 1e-6);
  const effectiveRelEps = relEpsDraft ?? String(inspectedSet?.checkerConfig.relEps || 1e-6);

  function buildCheckerOptions() {
    if (effectiveCheckerType === "float_eps") {
      const absEps = Number.parseFloat(effectiveAbsEps);
      const relEps = Number.parseFloat(effectiveRelEps);
      return {
        checkerType: "float_eps" as const,
        checkerConfig: {
          absEps: Number.isFinite(absEps) ? absEps : 1e-6,
          relEps: Number.isFinite(relEps) ? relEps : 1e-6,
        },
      };
    }
    return {
      checkerType: "standard" as const,
      checkerConfig: { absEps: 0, relEps: 0 },
    };
  }

  const currentSampleOrdinals = inspectedSet
    ? (sampleOrdinalsDraft[inspectedSet.id] ??
      inspectedSet.manifests.filter((m) => m.isSample).map((m) => m.ordinal))
    : [];

  const zipUploadMutation = useMutation({
    mutationFn: (file: File) =>
      uploadAdminProblemTestSetZIP(
        problemId,
        file,
        parseOrdinalsInput(uploadSampleInput),
        buildCheckerOptions(),
      ),
    onSuccess: async (created) => {
      setSelectedSetId(created.id);
      setFeedback(`已导入测试集 v${created.versionNum}（${created.caseCount} 个测试点）`);
      await onUpdated();
    },
  });

  const inlineUploadMutation = useMutation({
    mutationFn: () => uploadAdminProblemTestSetCases(problemId, inlineCases, buildCheckerOptions()),
    onSuccess: async (created) => {
      setSelectedSetId(created.id);
      setFeedback(`已从在线用例生成测试集 v${created.versionNum}，请点击激活使其生效`);
      await onUpdated();
    },
  });

  const activateMutation = useMutation({
    mutationFn: (payload: {
      testsetId: string;
      sampleOrdinals: number[];
      checkerType: CheckerType;
      checkerConfig: { absEps: number; relEps: number };
    }) => activateAdminProblemTestSet(problemId, payload),
    onSuccess: async () => {
      setFeedback("已更新比较器与公开样例标记并激活目标测试集");
      await onUpdated();
    },
  });

  function handleFiles(files: FileList | null) {
    const file = files?.[0];
    if (!file) return;
    setFeedback(null);
    zipUploadMutation.mutate(file);
  }

  function toggleOrdinal(testSetId: string, ordinal: number) {
    const base =
      sampleOrdinalsDraft[testSetId] ??
      testSets
        .find((ts) => ts.id === testSetId)
        ?.manifests.filter((m) => m.isSample)
        .map((m) => m.ordinal) ??
      [];
    const next = base.includes(ordinal)
      ? base.filter((item) => item !== ordinal)
      : [...base, ordinal].sort((a, b) => a - b);
    setSampleOrdinalsDraft((prev) => ({ ...prev, [testSetId]: next }));
  }

  const errorMessage =
    (zipUploadMutation.error instanceof Error ? zipUploadMutation.error.message : null) ??
    (inlineUploadMutation.error instanceof Error ? inlineUploadMutation.error.message : null) ??
    (activateMutation.error instanceof Error ? activateMutation.error.message : null);

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">输出比对器（Checker）设置</CardTitle>
          <CardDescription>
            上传新测试集或激活当前测试集时会同时应用此比较器设置；支持标准精确逐 token 与 float_eps
            浮点容差（拦截 NaN / Inf）。
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="checker-type">比较器模式</Label>
            <select
              id="checker-type"
              value={effectiveCheckerType}
              onChange={(e) => {
                const next = e.target.value as CheckerType;
                setCheckerTypeDraft(next);
              }}
              className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="standard">standard（逐 token 精确匹配）</option>
              <option value="float_eps">float_eps（浮点绝对/相对误差）</option>
            </select>
          </div>

          {effectiveCheckerType === "float_eps" ? (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="checker-abs-eps">绝对误差 absEps</Label>
                <Input
                  id="checker-abs-eps"
                  value={effectiveAbsEps}
                  onChange={(e) => setAbsEpsDraft(e.target.value)}
                  placeholder="1e-6"
                  className="font-mono text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="checker-rel-eps">相对误差 relEps</Label>
                <Input
                  id="checker-rel-eps"
                  value={effectiveRelEps}
                  onChange={(e) => setRelEpsDraft(e.target.value)}
                  placeholder="1e-6"
                  className="font-mono text-xs"
                />
              </div>
            </>
          ) : null}
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <FileArchive className="size-4 text-primary" aria-hidden="true" />
              ZIP 测试包拖拽上传
            </CardTitle>
            <CardDescription>
              支持 `.in` / `.out`（或 `.ans`）配对，上限 64 MiB 压缩 / 256 MiB 解压 / 400
              文件，自动拦截路径穿越与符号链接。
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="upload-sample-ordinals">
                默认设为公开样例的序号（逗号分隔，可留空）
              </Label>
              <Input
                id="upload-sample-ordinals"
                value={uploadSampleInput}
                onChange={(e) => setUploadSampleInput(e.target.value)}
                placeholder="例如 1,2"
              />
            </div>

            <div
              role="button"
              tabIndex={0}
              onClick={() => fileInputRef.current?.click()}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                handleFiles(e.dataTransfer.files);
              }}
              className={cn(
                "flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed p-8 text-center transition-colors",
                dragging
                  ? "border-primary bg-primary/10"
                  : "border-border/80 bg-muted/20 hover:border-primary/50 hover:bg-muted/35",
              )}
            >
              <Upload className="size-6 text-primary" aria-hidden="true" />
              <p className="mt-2 text-sm font-medium">
                {zipUploadMutation.isPending
                  ? "正在校验并上传至私有存储…"
                  : "拖拽 ZIP 到此处或点击选择文件"}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                导入后不会直接覆盖线上激活版本，需在下方清单确认后激活
              </p>
              <input
                ref={fileInputRef}
                type="file"
                accept=".zip,application/zip"
                aria-label="选择测试数据 ZIP 文件"
                className="sr-only"
                onChange={(e) => handleFiles(e.target.files)}
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">在线样例 / 用例编辑</CardTitle>
            <CardDescription>
              快速编写样例或小型测试集并存入私有对象存储（自动归一化为 LF）。
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="max-h-[320px] space-y-3 overflow-auto pr-1">
              {inlineCases.map((item, idx) => (
                <div key={idx} className="space-y-2 rounded-lg border border-border/70 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-medium">用例 #{idx + 1}</span>
                    <div className="flex items-center gap-3">
                      <label className="flex items-center gap-1.5 text-xs">
                        <input
                          type="checkbox"
                          aria-label={`用例 ${idx + 1} 公开样例`}
                          checked={item.isSample}
                          onChange={(e) =>
                            setInlineCases((prev) =>
                              prev.map((c, i) =>
                                i === idx ? { ...c, isSample: e.target.checked } : c,
                              ),
                            )
                          }
                        />
                        公开样例
                      </label>
                      {inlineCases.length > 1 ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="size-7 text-muted-foreground hover:text-destructive"
                          onClick={() => setInlineCases((prev) => prev.filter((_, i) => i !== idx))}
                          aria-label={`删除用例 ${idx + 1}`}
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      ) : null}
                    </div>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <textarea
                      aria-label={`用例 ${idx + 1} 输入`}
                      value={item.input}
                      onChange={(e) =>
                        setInlineCases((prev) =>
                          prev.map((c, i) => (i === idx ? { ...c, input: e.target.value } : c)),
                        )
                      }
                      rows={3}
                      placeholder="输入"
                      className="w-full rounded border border-input bg-background/70 p-2 font-mono text-xs"
                    />
                    <textarea
                      aria-label={`用例 ${idx + 1} 输出`}
                      value={item.output}
                      onChange={(e) =>
                        setInlineCases((prev) =>
                          prev.map((c, i) => (i === idx ? { ...c, output: e.target.value } : c)),
                        )
                      }
                      rows={3}
                      placeholder="期望输出"
                      className="w-full rounded border border-input bg-background/70 p-2 font-mono text-xs"
                    />
                  </div>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  setInlineCases((prev) => [...prev, { input: "", output: "", isSample: true }])
                }
              >
                <Plus className="size-3.5" />
                新增用例
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  setFeedback(null);
                  inlineUploadMutation.mutate();
                }}
                disabled={inlineUploadMutation.isPending || inlineCases.length === 0}
              >
                {inlineUploadMutation.isPending ? "生成中…" : "生成新测试集版本"}
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>

      {errorMessage ? (
        <p className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          {errorMessage}
        </p>
      ) : null}
      {feedback ? (
        <p className="rounded-lg border border-success/30 bg-success/10 px-3 py-2 text-xs text-success">
          {feedback}
        </p>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">测试集版本与脱敏清单检视</CardTitle>
          <CardDescription>
            只展示字节数、SHA-256 摘要与公开样例标记，隐藏测试点输入输出不返回给前端。
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {testSets.length === 0 ? (
            <p className="text-sm text-muted-foreground">尚未上传任何测试集。</p>
          ) : (
            <>
              <div className="flex flex-wrap gap-2">
                {testSets.map((ts) => {
                  const isActive = ts.id === activeTestsetId;
                  const isSelected = ts.id === inspectedSet?.id;
                  return (
                    <button
                      key={ts.id}
                      type="button"
                      onClick={() => setSelectedSetId(ts.id)}
                      className={cn(
                        "inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs transition-colors",
                        isSelected
                          ? "border-primary bg-primary/10 text-foreground"
                          : "border-border/70 bg-card hover:bg-muted/40",
                      )}
                    >
                      <span className="font-mono font-semibold">v{ts.versionNum}</span>
                      <span className="text-muted-foreground">{ts.caseCount} 点</span>
                      <Badge variant="outline" className="font-mono text-[10px]">
                        {ts.checkerType}
                      </Badge>
                      <Badge
                        variant={
                          ts.status === "READY"
                            ? "success"
                            : ts.status === "FAILED"
                              ? "destructive"
                              : "warning"
                        }
                      >
                        {ts.status}
                      </Badge>
                      {isActive ? (
                        <Badge variant="default" className="gap-1">
                          <CheckCircle2 className="size-3" />
                          已激活
                        </Badge>
                      ) : null}
                    </button>
                  );
                })}
              </div>

              {inspectedSet ? (
                <div className="space-y-3 rounded-lg border border-border/70 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-1 text-xs">
                      <p className="font-mono text-muted-foreground">
                        ID: {inspectedSet.id} · 总解压体积:{" "}
                        {inspectedSet.totalUncompressedBytes.toLocaleString("zh-CN")} B
                      </p>
                      <p className="font-mono text-[11px] text-muted-foreground">
                        ZIP SHA-256: {inspectedSet.archiveSha256 || "—"}
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      disabled={inspectedSet.status !== "READY" || activateMutation.isPending}
                      onClick={() => {
                        const chk = buildCheckerOptions();
                        activateMutation.mutate({
                          testsetId: inspectedSet.id,
                          sampleOrdinals: currentSampleOrdinals,
                          checkerType: chk.checkerType,
                          checkerConfig: chk.checkerConfig,
                        });
                      }}
                    >
                      {activateMutation.isPending
                        ? "激活中…"
                        : inspectedSet.id === activeTestsetId
                          ? "保存样例标记"
                          : "激活此测试集"}
                    </Button>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-border/60 text-muted-foreground">
                          <th className="py-2 pr-3">序号</th>
                          <th className="py-2 pr-3">公开样例</th>
                          <th className="py-2 pr-3">输入体积</th>
                          <th className="py-2 pr-3">输出体积</th>
                          <th className="py-2 pr-3">输入摘要</th>
                          <th className="py-2">输出摘要</th>
                        </tr>
                      </thead>
                      <tbody>
                        {inspectedSet.manifests.map((m) => {
                          const checked = currentSampleOrdinals.includes(m.ordinal);
                          return (
                            <tr key={m.ordinal} className="border-b border-border/40">
                              <td className="py-2 pr-3 font-mono">#{m.ordinal}</td>
                              <td className="py-2 pr-3">
                                <label className="inline-flex items-center gap-1.5">
                                  <input
                                    type="checkbox"
                                    aria-label={`测试点 ${m.ordinal} 公开样例`}
                                    checked={checked}
                                    onChange={() => toggleOrdinal(inspectedSet.id, m.ordinal)}
                                  />
                                  <span>{checked ? "公开" : "隐藏"}</span>
                                </label>
                              </td>
                              <td className="py-2 pr-3 font-mono">{m.inputBytes} B</td>
                              <td className="py-2 pr-3 font-mono">{m.outputBytes} B</td>
                              <td className="py-2 pr-3 font-mono text-[11px] text-muted-foreground">
                                {m.inputSha256.slice(0, 12)}…
                              </td>
                              <td className="py-2 font-mono text-[11px] text-muted-foreground">
                                {m.outputSha256.slice(0, 12)}…
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : null}
            </>
          )}
        </CardContent>
      </Card>

      {samples.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              当前已激活公开样例预览（{samples.length} 组）
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {samples.map((sample, index) => (
              <SampleBlock key={index} sample={sample} index={index} />
            ))}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

function parseOrdinalsInput(raw: string): number[] {
  return raw
    .split(",")
    .map((part) => Number.parseInt(part.trim(), 10))
    .filter((num) => Number.isInteger(num) && num > 0);
}
