import test from "node:test";
import assert from "node:assert/strict";

import {
    buildRepairPrompt,
    finalizeGeneratedText,
    generateWithSilentValidation,
    redactForbiddenTerms,
    validateGeneratedText,
} from "../utils/generationHarness.js";
import { getUtf8ByteLength } from "../utils/textProcessor.js";

test("validateGeneratedText detects strict record-rule violations", () => {
    const validation = validateGeneratedText(
        "학생은 국어시간에 발표를 하였음.\n결론적으로 성장함.",
        {
            forbiddenTerms: ["국어"],
            mode: "record",
            targetChars: 20,
        },
    );

    const codes = validation.issues.map((issue) => issue.code);

    assert.equal(validation.ok, false);
    assert.ok(codes.includes("forbidden_subject"));
    assert.ok(codes.includes("forbidden_term"));
    assert.ok(codes.includes("past_tense"));
    assert.ok(codes.includes("line_break"));
    assert.ok(codes.includes("summary_closing"));
    assert.ok(codes.includes("over_target_chars"));
});

test("validateGeneratedText accepts clean record text", () => {
    const validation = validateGeneratedText(
        "토론 활동에서 근거 자료를 정리하고 의견을 논리적으로 제시함.",
        {
            forbiddenTerms: ["국어"],
            mode: "record",
            targetChars: 100,
        },
    );

    assert.equal(validation.ok, true);
    assert.deepEqual(validation.issues, []);
});

test("validateGeneratedText detects a missing required activity or grade expression", () => {
    const validation = validateGeneratedText(
        "기후 변화가 생태계에 미치는 영향을 자료로 정리함.",
        {
            mode: "record",
            targetChars: 100,
            requiredContentGroups: [
                { label: "활동2", terms: ["지역 인구", "고령화"] },
                { label: "A 성취 표현", terms: ["주도", "심화"] },
            ],
        },
    );

    assert.equal(validation.ok, false);
    assert.equal(validation.issues.filter((issue) => issue.code === "missing_required_content").length, 2);
});

test("validateGeneratedText accepts activity evidence words separated within one sentence", () => {
    const validation = validateGeneratedText(
        "토론 과정에서 주장을 뒷받침하는 근거를 체계적으로 구성함.",
        {
            mode: "record",
            targetChars: 100,
            requiredContentGroups: [{ label: "활동1", terms: ["토론 근거"] }],
        },
    );

    assert.equal(validation.ok, true);
});

test("buildRepairPrompt names every missing required content group", () => {
    const prompt = buildRepairPrompt({
        text: "기후 변화가 생태계에 미치는 영향을 정리함.",
        issues: [{ code: "missing_required_content", message: "필수 활동 또는 성취 표현 누락" }],
        mode: "record",
        targetChars: 200,
        preserveTextOnLengthRepair: true,
        requiredContentGroups: [
            { label: "활동2", terms: ["지역 인구", "고령화"] },
            { label: "A 성취 표현", terms: ["주도", "심화"] },
        ],
    });

    assert.match(prompt, /활동2\(지역 인구 \/ 고령화\)/);
    assert.match(prompt, /A 성취 표현\(주도 \/ 심화\)/);
    assert.match(prompt, /모든 필수 활동에 분량을 균등하게 나누어 전체 본문을 다시 작성/);
});

test("validateGeneratedText enforces period and one-space sentence boundaries", () => {
    const invalidTexts = [
        "토론 활동에서 근거 자료를 정리함 발표 활동에서 의견을 논리적으로 제시함.",
        "토론 활동에서 근거 자료를 정리함.발표 활동에서 의견을 논리적으로 제시함.",
        "토론 활동에서 근거 자료를 정리함.  발표 활동에서 의견을 논리적으로 제시함.",
        "토론 활동에서 근거 자료를 정리함! 발표 활동에서 의견을 논리적으로 제시함.",
    ];

    for (const text of invalidTexts) {
        const validation = validateGeneratedText(text, {
            mode: "record",
            targetChars: 120,
        });

        assert.equal(validation.ok, false, text);
        assert.ok(validation.issues.some((issue) => issue.code === "sentence_spacing"), JSON.stringify(validation.issues));
    }
});

test("finalizeGeneratedText inserts a period before a following sentence after a declarative ending", () => {
    // Given
    const rawText = "토론에서 다양한 근거를 비교하여 설득력을 높인다 발표에서 질문에 답변함";

    // When
    const text = finalizeGeneratedText(rawText, 120, 0, "record");

    // Then
    assert.equal(text, "토론에서 다양한 근거를 비교하여 설득력을 높인다. 발표에서 질문에 답변함.");
});

test("finalizeGeneratedText removes a repeated final sentence", () => {
    // Given
    const rawText = "토론에서 근거를 비교하여 주장을 정리함. 발표에서 질문에 답변함. 발표에서 질문에 답변함.";

    // When
    const text = finalizeGeneratedText(rawText, 160, 0, "record");

    // Then
    assert.equal(text, "토론에서 근거를 비교하여 주장을 정리함. 발표에서 질문에 답변함.");
});

test("finalizeGeneratedText preserves periods inside English initialisms", () => {
    // Given
    const rawText = "V.I.P 경호 상황의 대응 절차를 분석하고 안전 수칙을 정리함.";

    // When
    const text = finalizeGeneratedText(rawText, 120, 0, "record");

    // Then
    assert.equal(text, rawText);
});

test("validateGeneratedText accepts periods inside English initialisms", () => {
    // Given
    const text = "V.I.P. 경호 상황의 대응 절차를 분석하고 안전 수칙을 정리함.";

    // When
    const validation = validateGeneratedText(text, { mode: "record", targetChars: 120 });

    // Then
    assert.equal(validation.ok, true);
});

test("validateGeneratedText accepts common noun endings used in records", () => {
    for (const text of [
        "드리블 상황에서 움직임을 예술적인 차원으로 끌어올리는 탐구 정신을 지님.",
        "공의 궤적을 예측하고 상황에 맞게 드리블을 수정하는 전술적 사고가 나타남.",
        "반복 훈련을 통해 볼 터치 정확도를 끌어올리며 기술적 숙련도를 높여감.",
        "자료를 분석하고 협업 과정에서 문제 해결 역량을 성장시킴.",
        "친구의 의견을 경청하는 태도가 학급 분위기에 긍정적인 영향을 미침.",
    ]) {
        const validation = validateGeneratedText(text, {
            mode: "record",
            targetChars: 120,
        });
        assert.equal(validation.ok, true, `${text}: ${JSON.stringify(validation.issues)}`);
    }
});

test("validateGeneratedText rejects past-tense connective forms in records", () => {
    const validation = validateGeneratedText(
        "자료 해석 능력을 향상시켰으며 작품 분석 방법을 연습했으나 근거를 정리함.",
        {
            mode: "record",
            targetChars: 120,
        },
    );

    assert.equal(validation.ok, false);
    assert.ok(validation.issues.some((issue) => issue.code === "past_tense"));
});

test("validateGeneratedText rejects model compliance notes", () => {
    const validation = validateGeneratedText(
        "여름방학 동안 가족 대화 시간을 마련해 주시기 바랍니다. ※ 주의: 시스템 오류로 재작성 요청이 필요합니다.",
        {
            mode: "letter",
            targetChars: 160,
        },
    );

    assert.equal(validation.ok, false);
    assert.ok(validation.issues.some((issue) => issue.code === "meta_text"));
});

test("validateGeneratedText rejects byte-count meta text", () => {
    const validation = validateGeneratedText(
        "친구의 의견을 경청하고 핵심을 정리함. (1499byte).",
        {
            mode: "record",
            targetChars: 120,
        },
    );

    assert.equal(validation.ok, false);
    assert.ok(validation.issues.some((issue) => issue.code === "meta_text"));
});

test("validateGeneratedText rejects expansion-framework narration", () => {
    const validation = validateGeneratedText(
        "친구의 의견을 끝까지 듣고 핵심을 정리함. Why-How-What-Learn 구조를 적용해 확장해 서술하면 협업의 중요성을 인식함.",
        {
            mode: "record",
            targetChars: 160,
        },
    );

    assert.equal(validation.ok, false);
    assert.ok(validation.issues.some((issue) => issue.code === "meta_text"));
});

test("validateGeneratedText rejects length-adjustment narration", () => {
    const validation = validateGeneratedText(
        "친구의 의견을 끝까지 듣고 핵심을 정리함. (분량 초과로 마지막 문장 줄임) 협력적 태도를 보임.",
        {
            mode: "record",
            targetChars: 160,
        },
    );

    assert.equal(validation.ok, false);
    assert.ok(validation.issues.some((issue) => issue.code === "meta_text"));
});

test("validateGeneratedText rejects visible A through E grade labels in record text", () => {
    for (const text of [
        "토론 활동[A]에서 근거 자료를 정리하고 의견을 논리적으로 제시함.",
        "탐구 과정에서 자료를 정리하고 A등급 수준의 설명으로 연결함.",
        "발표 활동에서 핵심 개념을 정리하고 수행 과정을 설명함(B).",
    ]) {
        const validation = validateGeneratedText(text, {
            mode: "record",
            targetChars: 120,
        });
        assert.equal(validation.ok, false, text);
        assert.ok(validation.issues.some((issue) => issue.code === "grade_label"), JSON.stringify(validation.issues));
    }
});

test("finalizeGeneratedText strips expanded grade narration only when requested", () => {
    const source = "자료를 조사함. E 성취 수준에 따라 기초 학습 지원이 필요함.";

    assert.equal(
        finalizeGeneratedText(source, 120, 0, "record"),
        source,
    );
    assert.equal(
        finalizeGeneratedText(source, 120, 0, "record", { stripExpandedGradeLabels: true }),
        "자료를 조사함. 기초 학습 지원이 필요함.",
    );
});

test("validateGeneratedText does not treat content analysis phrasing as meta text", () => {
    const validation = validateGeneratedText(
        "슈팅 동작에서 신체 움직임을 관찰하고 분석 결과를 바탕으로 자세를 수정함.",
        {
            mode: "record",
            targetChars: 120,
        },
    );

    assert.equal(validation.ok, true);
    assert.deepEqual(validation.issues, []);
});

test("validateGeneratedText detects text that is far shorter than the target band", () => {
    const validation = validateGeneratedText(
        "공의 궤적을 예측하고 드리블 방향을 조절함.",
        {
            minTargetChars: 120,
            mode: "record",
            targetChars: 200,
        },
    );

    assert.equal(validation.ok, false);
    assert.ok(validation.issues.some((issue) => issue.code === "under_min_chars"));
});

test("validateGeneratedText detects text below the selected byte band", () => {
    const validation = validateGeneratedText(
        "공의 궤적을 예측하고 드리블 방향을 조절함.",
        {
            minTargetBytes: 1350,
            minTargetChars: 0,
            mode: "record",
            targetChars: 490,
        },
    );

    assert.equal(validation.ok, false);
    assert.ok(validation.issues.some((issue) => issue.code === "under_min_bytes"));
});

test("validateGeneratedText detects text above the selected byte limit", () => {
    const validation = validateGeneratedText(
        "가".repeat(501) + ".",
        {
            maxTargetBytes: 1500,
            minTargetBytes: 0,
            minTargetChars: 0,
            mode: "record",
            targetChars: 650,
        },
    );

    assert.equal(validation.ok, false);
    assert.ok(validation.issues.some((issue) => issue.code === "over_target_bytes"));
});

test("validateGeneratedText allows the expanded 1500-byte character guide", () => {
    const validation = validateGeneratedText(
        `${"a".repeat(520)}함.`,
        {
            maxTargetBytes: 1500,
            minTargetBytes: 0,
            minTargetChars: 0,
            mode: "record",
            targetChars: 589,
        },
    );

    assert.equal(validation.ok, true, JSON.stringify(validation.issues));
});

test("validateGeneratedText accepts clean letter text", () => {
    const validation = validateGeneratedText(
        "학교 생활에 성실하게 참여하며 친구들의 의견을 존중하는 태도가 돋보였습니다.",
        {
            forbiddenTerms: ["홍길동"],
            mode: "letter",
            targetChars: 120,
        },
    );

    assert.equal(validation.ok, true);
    assert.deepEqual(validation.issues, []);
});

test("validateGeneratedText rejects student subjects embedded in letter text", () => {
    const validation = validateGeneratedText(
        "한 학기 동안 학생은 학교생활에 성실하게 참여했습니다.",
        {
            mode: "letter",
            targetChars: 120,
        },
    );

    assert.equal(validation.ok, false);
    assert.ok(validation.issues.some((issue) => issue.code === "forbidden_subject"));
});

test("validateGeneratedText accepts polite future endings in letters", () => {
    const validation = validateGeneratedText(
        "성실한 태도로 생활하며 스스로 성장하는 알찬 여름방학이 되기를 진심으로 응원하겠습니다.",
        {
            mode: "letter",
            targetChars: 120,
        },
    );

    assert.equal(validation.ok, true);
    assert.deepEqual(validation.issues, []);
});

test("validateGeneratedText rejects direct 해보세요-style advice in letters", () => {
    const validation = validateGeneratedText(
        "학교생활에 성실하게 참여하며 차분한 태도가 돋보였습니다. 여름방학 동안 학업 계획을 세워 실천해보세요.",
        {
            mode: "letter",
            targetChars: 160,
        },
    );

    assert.equal(validation.ok, false);
    assert.ok(validation.issues.some((issue) => issue.code === "direct_advice"));
});

test("validateGeneratedText rejects closing transition phrases in records and letters", () => {
    const recordValidation = validateGeneratedText(
        "자료 조사 과정에서 핵심 정보를 정리하고 발표함. 마지막으로 토의 내용을 바탕으로 쟁점을 정리함.",
        {
            mode: "record",
            targetChars: 120,
        },
    );
    const letterValidation = validateGeneratedText(
        "학교 생활에 성실하게 참여하며 친구들의 의견을 존중하는 태도가 돋보입니다. 마지막으로 가정에서도 꾸준한 격려를 부탁드립니다.",
        {
            mode: "letter",
            targetChars: 120,
        },
    );

    assert.equal(recordValidation.ok, false);
    assert.equal(letterValidation.ok, false);
    assert.ok(recordValidation.issues.some((issue) => issue.code === "summary_closing"));
    assert.ok(letterValidation.issues.some((issue) => issue.code === "summary_closing"));
});

test("validateGeneratedText rejects generic all-activity summary sentences in records", () => {
    for (const phrase of ["모든 활동에서", "각 활동에서", "모든 상황에서"]) {
        const validation = validateGeneratedText(
            `자료 조사 과정에서 핵심 정보를 정리함. ${phrase} 자기주도적인 태도를 보임.`,
            {
                mode: "record",
                targetChars: 120,
            },
        );

        assert.equal(validation.ok, false, phrase);
        assert.ok(validation.issues.some((issue) => issue.code === "summary_closing"));
    }
});

test("validateGeneratedText rejects letter text that misses required settings or uses blocked terms", () => {
    const validation = validateGeneratedText(
        "학교 생활에 성실하게 참여하며 친구들의 의견을 존중하는 태도가 돋보였습니다. 여름방학 동안 건강한 생활 습관을 이어 가기 바랍니다.",
        {
            mode: "letter",
            targetChars: 160,
            requiredTerms: ["겨울방학", "학업"],
            bannedTerms: ["여름방학"],
        },
    );

    assert.equal(validation.ok, false);
    assert.ok(validation.issues.some((issue) => issue.code === "missing_required_term" && issue.detail === "겨울방학"));
    assert.ok(validation.issues.some((issue) => issue.code === "missing_required_term" && issue.detail === "학업"));
    assert.ok(validation.issues.some((issue) => issue.code === "banned_term" && issue.detail === "여름방학"));
});

test("validateGeneratedText rejects model help text in letters", () => {
    const validation = validateGeneratedText(
        "키워드가 입력되지 않아 내용을 구성하는 데 어려움이 있습니다. 학생의 성장 과정이 담긴 구체적인 활동 내용이나 태도를 알려주시면 완성도 높은 가정통신문을 작성해 드리겠습니다.",
        {
            mode: "letter",
            targetChars: 160,
        },
    );

    assert.equal(validation.ok, false);
    assert.ok(validation.issues.some((issue) => issue.code === "meta_text"));
});

test("validateGeneratedText can require vacation advice domains in letters", () => {
    const validation = validateGeneratedText(
        "성실하게 학교생활에 참여했습니다. 여름방학 동안 학업 계획을 차근차근 실천해 주시기 바랍니다.",
        {
            mode: "letter",
            targetChars: 160,
            requiredAdviceDomains: true,
        },
    );

    assert.equal(validation.ok, false);
    assert.ok(validation.issues.some((issue) => issue.code === "missing_advice_domain"));
});

test("generateWithSilentValidation repairs missing vacation advice domains", async () => {
    const result = await generateWithSilentValidation({
        prompt: "가정통신문을 작성하세요.",
        maxTargetBytes: 1000,
        minTargetBytes: 0,
        targetChars: 490,
        mode: "letter",
        requiredAdviceDomains: true,
        maxRepairAttempts: 0,
        generateOnce: async () => "성실하게 학교생활에 참여했습니다. 여름방학 동안 학업 계획을 차근차근 실천해 주시기 바랍니다.",
    });

    assert.equal(result.validation.ok, true);
    assert.match(result.text, /학업|학습|배움|공부|계획/);
    assert.match(result.text, /건강|생활\s*리듬|휴식|몸과\s*마음/);
    assert.match(result.text, /친구|관계|배려|존중|경청|협력/);
    assert.match(result.text, /가족|가정|대화|지지|격려|관심/);
});

test("generateWithSilentValidation deterministically repairs missing letter setting terms", async () => {
    const result = await generateWithSilentValidation({
        prompt: "가정통신문을 작성하세요.",
        minTargetChars: 0,
        targetChars: 600,
        mode: "letter",
        requiredTerms: ["여름방학"],
        bannedTerms: ["겨울방학", "새 학기"],
        maxRepairAttempts: 1,
        generateOnce: async () => "성실한 태도로 학교생활에 참여하며 친구들과 원만하게 지내는 모습이 돋보였습니다.",
    });

    assert.equal(result.validation.ok, true);
    assert.match(result.text, /여름방학/);
    assert.doesNotMatch(result.text, /학업,\s*건강/);
    assert.doesNotMatch(result.text, /이러한 성장이 생활 습관으로 자연스럽게 이어질 수 있도록 가정에서 차분히 살펴봐 주시기 바랍니다/);
});

test("generateWithSilentValidation preserves required letter terms after byte fitting", async () => {
    const result = await generateWithSilentValidation({
        prompt: "가정통신문을 작성하세요.",
        maxTargetBytes: 360,
        minTargetBytes: 0,
        targetChars: 600,
        mode: "letter",
        requiredTerms: ["여름방학"],
        bannedTerms: ["겨울방학", "새 학기"],
        maxRepairAttempts: 1,
        generateOnce: async () => "학업에 성실히 참여하며 친구관계를 소중히 여기는 태도가 돋보였습니다. 가족관계를 돌아보며 건강한 생활 습관을 이어 가기 바랍니다.",
    });

    assert.equal(result.validation.ok, true);
    assert.match(result.text, /여름방학/);
    assert.doesNotMatch(result.text, /학업,\s*건강,\s*친구관계,\s*가족관계/);
});

test("generateWithSilentValidation expands repaired letter text to the byte minimum", async () => {
    const result = await generateWithSilentValidation({
        prompt: "가정통신문을 작성하세요.",
        maxTargetBytes: 600,
        minTargetBytes: 510,
        targetChars: 600,
        mode: "letter",
        requiredTerms: ["여름방학"],
        bannedTerms: ["겨울방학", "새 학기"],
        maxRepairAttempts: 1,
        generateOnce: async () => "친구관계가 원만하고 학업에 성실히 참여했습니다.",
    });

    assert.equal(result.validation.ok, true);
    assert.equal(result.acceptedWithLengthWarning, undefined);
    assert.doesNotMatch(result.text, /학업,\s*건강,\s*친구관계,\s*가족관계/);
    assert.doesNotMatch(result.text, /성장 흐름.*이 흐름/s);
});

test("generateWithSilentValidation fills a small byte gap in letter output", async () => {
    const result = await generateWithSilentValidation({
        prompt: "가정통신문을 작성하세요.",
        maxTargetBytes: 600,
        minTargetBytes: 510,
        targetChars: 600,
        mode: "letter",
        requiredTerms: ["겨울방학", "새 학기"],
        bannedTerms: ["여름방학"],
        maxRepairAttempts: 1,
        generateOnce: async () => "주변 친구들의 의견을 경청하고 갈등 상황에서도 배려하는 태도를 실천하여 원만한 친구관계를 유지하였습니다. 스스로 학습 계획을 세우고 꾸준히 실천하며 학업에 몰입하는 자기주도적인 모습이 매우 돋보였습니다. 겨울방학과 새 학기 준비 과정에서 가정에서 생활 리듬과 배움의 태도를 꾸준히 살피며 긍정적인 성장을 이어 갈 수 있도록 격려해 주시기 바랍니다.",
    });

    assert.equal(result.validation.ok, true);
    assert.equal(result.acceptedWithLengthWarning, undefined);
});

test("generateWithSilentValidation retries incomplete letter endings instead of accepting them", async () => {
    const prompts = [];

    const result = await generateWithSilentValidation({
        prompt: "가정통신문을 작성하세요.",
        minTargetChars: 0,
        targetChars: 180,
        mode: "letter",
        maxRepairAttempts: 1,
        generateOnce: async (prompt) => {
            prompts.push(prompt);
            if (prompts.length === 1) {
                return "여름방학 동안 건강한 생활 리듬을 유지";
            }
            return "학교생활에 성실하게 참여했습니다. 여름방학 동안 건강한 생활 리듬을 유지해 주시기 바랍니다.";
        },
    });

    assert.equal(result.validation.ok, true);
    assert.equal(result.attempts, 2);
    assert.equal(result.acceptedWithLengthWarning, undefined);
});

test("generateWithSilentValidation retries incomplete record endings instead of accepting them", async () => {
    const prompts = [];

    const result = await generateWithSilentValidation({
        prompt: "과세특을 작성하세요.",
        minTargetBytes: 0,
        minTargetChars: 0,
        targetChars: 180,
        mode: "record",
        maxRepairAttempts: 1,
        generateOnce: async (prompt) => {
            prompts.push(prompt);
            if (prompts.length === 1) {
                return "토론 활동에서 여러 근거를 비교하며 의견을 정리하는 태도";
            }
            return "토론 활동에서 여러 근거를 비교하며 의견을 정리함. 발표 과정에서 질문을 검토하고 답변을 구성함.";
        },
    });

    assert.equal(result.attempts, 2);
    assert.equal(result.acceptedWithLengthWarning, undefined);
    assert.equal(result.validation.issues.some((issue) => issue.code === "incomplete_sentence"), false);
});

test("generateWithSilentValidation formats missing sentence periods and spaces", async () => {
    const recordResult = await generateWithSilentValidation({
        prompt: "과세특을 작성하세요.",
        minTargetChars: 0,
        targetChars: 140,
        mode: "record",
        maxRepairAttempts: 0,
        generateOnce: async () => "토론 활동에서 근거 자료를 정리함 발표 활동에서 의견을 논리적으로 제시함",
    });
    const letterResult = await generateWithSilentValidation({
        prompt: "가정통신문을 작성하세요.",
        minTargetChars: 0,
        targetChars: 180,
        mode: "letter",
        maxRepairAttempts: 0,
        generateOnce: async () => "학교생활에 성실하게 참여했습니다 여름방학 동안 건강한 생활 리듬을 유지해 주시기 바랍니다",
    });

    assert.equal(recordResult.text, "토론 활동에서 근거 자료를 정리함. 발표 활동에서 의견을 논리적으로 제시함.");
    assert.equal(recordResult.validation.ok, true);
    assert.equal(letterResult.text, "학교생활에 성실하게 참여했습니다. 여름방학 동안 건강한 생활 리듬을 유지해 주시기 바랍니다.");
    assert.equal(letterResult.validation.ok, true);
});

test("finalizeGeneratedText does not split ordinary words ending in 다 or 요", () => {
    const source = "기후변화의 주요 원인을 분석하고 대안을 고려하기보다 실행 가능성을 먼저 검토함.";
    const result = finalizeGeneratedText(source, 300, 1000, "record");

    assert.doesNotMatch(result, /주요\. 원인/);
    assert.doesNotMatch(result, /고려하기보다\. 실행/);
    assert.equal(result, source);
});

test("generateWithSilentValidation expands letter output before using the length-only fallback", async () => {
    const result = await generateWithSilentValidation({
        prompt: "가정통신문을 작성하세요.",
        maxTargetBytes: 1000,
        minTargetBytes: 850,
        targetChars: 1000,
        mode: "letter",
        requiredTerms: ["여름방학"],
        bannedTerms: ["겨울방학", "새 학기"],
        maxRepairAttempts: 0,
        generateOnce: async () => "친구들의 의견을 차분히 듣고 배려하려는 태도가 한 학기 동안 꾸준히 이어졌습니다. 여름방학 동안 이러한 성장이 생활 습관으로 이어질 수 있도록 가정에서 함께 살펴봐 주시기 바랍니다.",
    });

    assert.equal(result.validation.ok, true);
    assert.equal(result.acceptedWithLengthWarning, undefined);
});

test("Solar letter repair replaces the short draft without appending stock advice", async () => {
    const shortDraft = "학교생활에 차분히 참여했습니다. 여름방학에는 학습 계획을 살펴봐 주시기 바랍니다.";
    const revisedDraft = "한 학기 동안 학교생활에 성실하게 참여했습니다. 여름방학에는 정해 둔 시간에 짧게 복습하고, 일정한 시각에 잠들며 무리 없이 생활할 수 있도록 살펴봐 주시기 바랍니다. 친구의 이야기를 끝까지 듣는 태도를 가족과의 대화에서도 이어 갈 수 있도록 격려해 주시기 바랍니다.";
    const prompts = [];
    const result = await generateWithSilentValidation({
        prompt: "여름방학 가정통신문을 작성하세요.",
        minTargetBytes: getUtf8ByteLength(revisedDraft),
        maxTargetBytes: 1000,
        mode: "letter",
        requiredTerms: ["여름방학"],
        preserveTextOnLengthRepair: true,
        acceptLengthOnlyResult: false,
        generateOnce: async (prompt) => {
            prompts.push(prompt);
            return prompts.length === 1 ? shortDraft : revisedDraft;
        },
    });

    assert.equal(prompts.length, 2);
    assert.match(prompts[1], /기존 조언을 반복하지 말고.*전체 본문을 다시 작성/);
    assert.equal(result.text, revisedDraft);
    assert.equal(result.validation.ok, true);
});

test("ordered content groups flag a record that opens with the second activity", () => {
    const options = {
        targetChars: 150,
        requiredContentGroups: [
            { label: "활동1", terms: ["종이컵과 금속컵"], inOrder: true },
            { label: "활동2", terms: ["측정값을 선그래프로"], inOrder: true },
        ],
    };
    const first = "종이컵과 금속컵의 온도를 비교함.";
    const second = "측정값을 선그래프로 정리함.";

    assert.ok(validateGeneratedText(`${second} ${first}`, options).issues.some(({ code }) => code === "activity_order"));
    assert.equal(validateGeneratedText(`${first} ${second}`, options).ok, true);
});

test("generateWithSilentValidation silently retries with a repair prompt", async () => {
    const prompts = [];

    const result = await generateWithSilentValidation({
        prompt: "원본 프롬프트",
        minTargetChars: 0,
        targetChars: 100,
        forbiddenTerms: ["국어"],
        requiredContentGroups: [{ label: "발표 근거", terms: ["근거 자료"] }],
        mode: "record",
        generateOnce: async (prompt) => {
            prompts.push(prompt);
            if (prompts.length === 1) {
                return "학생은 국어시간에 발표를 하였음.";
            }
            return "발표 활동에서 근거 자료를 정리하고 의견을 논리적으로 제시함.";
        },
    });

    assert.equal(result.text, "발표 활동에서 근거 자료를 정리하고 의견을 논리적으로 제시함.");
    assert.equal(result.attempts, 2);
    assert.equal(result.repaired, true);
    assert.match(prompts[1], /규칙 위반/);
});

test("repair prompts omit forbidden terms from issues, source conditions and the draft", () => {
    const forbiddenTerms = ["가명학생", "가상과목", "가상동아리"];
    const draft = `${forbiddenTerms.join(" ")}의 발표를 정리함.`;
    const { issues } = validateGeneratedText(draft, { forbiddenTerms });
    const repaired = buildRepairPrompt({
        text: draft,
        sourcePrompt: `${draft} 원본의 발표 근거에 따라 작성함.`,
        issues,
        forbiddenTerms,
        privateTerms: ["가명학생"],
        targetChars: 150,
    });
    // AI 요청에서는 학생 이름만 지운다(과목명·동아리명은 개인정보가 아니고 일반 단어를 망가뜨릴 수 있어 남김)
    assert.ok(!repaired.includes("가명학생"));
    assert.match(repaired, /학생 이름, 과목명, 동아리명 같은 고유명사/);
    assert.match(repaired, /원본의 발표 근거/);
});

test("generateWithSilentValidation accepts output below the target band without repair", async () => {
    const prompts = [];

    const result = await generateWithSilentValidation({
        prompt: "원본 프롬프트",
        minTargetChars: 80,
        targetChars: 120,
        mode: "record",
        generateOnce: async (prompt) => {
            prompts.push(prompt);
            if (prompts.length === 1) {
                return "공의 궤적을 예측하고 드리블 방향을 조절함.";
            }
            return "공의 궤적을 예측하고 상대 움직임에 따라 드리블 방향을 조절하는 과정에서 판단력을 보임. 슈팅 동작의 체중 이동을 관찰하고 자세를 수정하며 정확도를 높이려는 노력이 돋보임.";
        },
    });

    assert.equal(result.validation.ok, false);
    assert.equal(result.acceptedWithLengthWarning, true);
    assert.equal(result.attempts, 1);
    assert.equal(prompts.length, 1);
});

test("generateWithSilentValidation uses byte limit as primary length rule", async () => {
    const result = await generateWithSilentValidation({
        prompt: "원본 작성 조건",
        maxTargetBytes: 1000,
        minTargetBytes: 900,
        targetChars: 393,
        mode: "record",
        generateOnce: async () => "가".repeat(310) + "함.",
    });

    assert.equal(result.validation.ok, true);
});

test("generateWithSilentValidation gives repair prompts the original source prompt for expansion", async () => {
    const prompts = [];

    await generateWithSilentValidation({
        prompt: "토의하기, 연설하기, 독서감상문 작성 내용을 모두 반영",
        acceptLengthOnlyResult: false,
        maxTargetBytes: 1000,
        minTargetBytes: 900,
        targetChars: 393,
        mode: "record",
        generateOnce: async (prompt) => {
            prompts.push(prompt);
            if (prompts.length === 1) return "토의 내용을 정리함.";
            return "가".repeat(310) + "함.";
        },
    });

    assert.match(prompts[1], /원래 작성 조건/);
    assert.match(prompts[1], /토의하기, 연설하기, 독서감상문 작성 내용을 모두 반영/);
});

test("buildRepairPrompt preserves source facts without exposing framework labels", () => {
    const prompt = buildRepairPrompt({
        text: "토의 내용을 정리함.",
        issues: [{ code: "under_min_bytes", message: "목표 byte 미달", detail: "100/900byte" }],
        sourcePrompt: "토의하기, 연설하기, 독서감상문 작성 내용을 모두 반영",
        maxTargetBytes: 1000,
        minTargetBytes: 900,
        targetChars: 393,
        mode: "record",
    });

    assert.match(prompt, /동기/);
    assert.match(prompt, /수행 과정/);
    assert.match(prompt, /관찰 가능한 결과/);
    assert.match(prompt, /성장 단서/);
    assert.doesNotMatch(prompt, /Why-How-What-Learn/);
    assert.match(prompt, /입력된 활동/);
    assert.match(prompt, /새 사실.*지어내지/);
});

test("strict length repair proposes only missing interpretations and growth tied to the input", () => {
    // Given
    const issues = [{ code: "under_min_bytes", message: "목표 byte 미달" }];

    // When
    const prompt = buildRepairPrompt({
        text: "토론에서 근거를 비교함.",
        issues,
        sourcePrompt: "토론 활동을 기록하세요. 좋은 예시: 토론 대회에서 수상함.",
        lengthRepairFacts: "토론에서 근거를 비교함",
        missingLayers: [{ keyword: "근거를 비교함", layer: "attitude" }],
        targetChars: 300,
        minTargetBytes: 600,
        maxTargetBytes: 700,
        mode: "record",
        preserveTextOnLengthRepair: true,
        strictFacts: true,
    });

    // Then
    assert.match(prompt, /빠진 층.*태도·역량 또는 의미·성장 가능성만 새 문장으로 제시/);
    assert.match(prompt, /기존 행동이나 평가를 다시 쓰지 않음/);
    assert.match(prompt, /작품명.*도구.*결과.*발표나 협력.*반복이나 기간을 추가하지 않음/);
    assert.match(prompt, /\[빠진 층\]\n- 근거를 비교함: 드러난 태도·역량/);
    assert.match(prompt, /빠진 층을 보완한 뒤에는 목표보다 짧아도 됨/);
    assert.match(prompt, /\[원래 입력\]\n토론에서 근거를 비교함/);
    assert.doesNotMatch(prompt, /창작|토론 대회|좋은 예시/);
});

test("buildRepairPrompt allows grounded creative detail by default to fill the length", () => {
    const prompt = buildRepairPrompt({
        text: "토론에서 근거를 비교함.",
        issues: [{ code: "under_min_bytes", message: "목표 byte 미달" }],
        sourcePrompt: "토론 활동을 기록하세요. 개인별 활동: 반론 근거 표를 만들어 발표함.",
        targetChars: 300,
        minTargetBytes: 600,
        maxTargetBytes: 700,
        mode: "record",
        preserveTextOnLengthRepair: true,
    });

    assert.match(prompt, /핵심 키워드의 다른 관찰 관점과 성취 수준을 담아 뒤에 추가할 새 문장만 반환/);
    assert.match(prompt, /수행 과정.*사고.*태도.*피드백.*자연스럽게 창작/);
    assert.doesNotMatch(prompt, /분량 목표보다 사실에 맞는 서술을 우선/);
    assert.match(prompt, /작품명.*수상.*기관.*점수.*수치/);
});

test("buildRepairPrompt reminds models to use period-space sentence boundaries", () => {
    const prompt = buildRepairPrompt({
        text: "토론 활동에서 근거 자료를 정리함 발표함.",
        issues: [{ code: "sentence_spacing", message: "문장 마침표/띄어쓰기 오류" }],
        targetChars: 120,
        mode: "record",
    });

    assert.match(prompt, /마침표\(\.\)/);
    assert.match(prompt, /한 칸/);
    assert.match(prompt, /마지막 문장/);
    assert.match(prompt, /지침 충돌[\s\S]*설명하지/);
    assert.match(prompt, /주의[\s\S]*시스템 오류[\s\S]*재작성 요청/);
});

test("buildRepairPrompt removes grade labels and direct letter advice", () => {
    const recordPrompt = buildRepairPrompt({
        text: "토론 활동[A]에서 근거를 정리하고 발표함.",
        issues: [{ code: "grade_label", message: "등급 기호 출력" }],
        targetChars: 120,
        mode: "record",
    });
    const letterPrompt = buildRepairPrompt({
        text: "여름방학 동안 학업 계획을 세워 해보세요.",
        issues: [{ code: "direct_advice", message: "직접 지시형 표현 포함" }],
        targetChars: 160,
        mode: "letter",
    });

    assert.match(recordPrompt, /A\/B\/C\/D\/E/);
    assert.match(recordPrompt, /\[A\]/);
    assert.match(recordPrompt, /\(A\)/);
    assert.match(letterPrompt, /해보세요/);
    assert.match(letterPrompt, /바랍니다/);
});

test("buildRepairPrompt makes byte shortfall explicit for long byte targets", () => {
    const text = "媛".repeat(100) + "??";
    const currentBytes = getUtf8ByteLength(text);
    const minTargetBytes = 1275;
    const prompt = buildRepairPrompt({
        text,
        issues: [{ code: "under_min_bytes", message: "紐⑺몴 byte 誘몃떖", detail: "902/1275byte" }],
        sourcePrompt: "?먮낯 ?묒꽦 議곌굔",
        maxTargetBytes: 1500,
        minTargetBytes,
        targetChars: 589,
        mode: "record",
    });

    assert.ok(prompt.includes(`Current bytes: ${currentBytes}byte`));
    assert.ok(prompt.includes(`Missing bytes: ${minTargetBytes - currentBytes}byte`));
    assert.ok(prompt.includes("under 1500byte"));
    assert.ok(prompt.includes("Write 521-589 Korean visible characters"));
});

test("buildRepairPrompt asks for only new observations during short-output repair", () => {
    const prompt = buildRepairPrompt({
        text: "자료를 조사하고 결과를 발표함.",
        issues: [{ code: "under_min_bytes", message: "목표 byte 미달" }],
        sourcePrompt: "환경 문제 탐구",
        targetChars: 589,
        maxTargetBytes: 1500,
        minTargetBytes: 1275,
        mode: "record",
        preserveTextOnLengthRepair: true,
    });

    assert.match(prompt, /기존 본문은 시스템이 유지/);
    assert.match(prompt, /기존 본문을 다시 출력하거나 요약하지 말고/);
    assert.match(prompt, /추가할 새 문장만 반환/);
});

test("length repair with activity facts requests candidates without repeating the full-draft instructions", () => {
    const prompt = buildRepairPrompt({
        text: "조사한 자료를 표로 정리함.",
        issues: [{ code: "under_min_bytes", message: "목표 byte 미달" }],
        sourcePrompt: "전체 본문을 다시 쓰고 모든 활동을 처음부터 포함함.",
        lengthRepairFacts: "가명학생이 상권 자료를 조사함.",
        forbiddenTerms: ["가명학생"],
        privateTerms: ["가명학생"],
        targetChars: 589,
        maxTargetBytes: 1500,
        minTargetBytes: 1275,
        preserveTextOnLengthRepair: true,
    });
    assert.match(prompt, /상권 자료를 조사함/);
    assert.match(prompt, /새 관찰 문장 후보만 반환/);
    assert.doesNotMatch(prompt, /가명학생|전체 본문을 다시 쓰고/);
});

test("record repair with a grade mismatch focuses on the affected activities", () => {
    const prompt = buildRepairPrompt({
        text: "상권 자료를 수집함.",
        issues: [{ code: "grade_tone_mismatch", detail: "활동1(E): E 수준 표현 누락" }],
        sourcePrompt: "전체 원본 지침",
        lengthRepairFacts: "상권 자료 수집 (성취도 E)",
        activityToneRules: [{
            label: "활동1",
            grade: "E",
            anchors: ["상권 자료"],
            evidence: ["지속적인 개별 지도"],
        }],
        targetChars: 589,
        maxTargetBytes: 1500,
        minTargetBytes: 1275,
        preserveTextOnLengthRepair: true,
    });
    assert.match(prompt, /활동1\(E\).*상권 자료.*지속적인 개별 지도/);
    assert.match(prompt, /E 수준 표현 누락/);
    assert.doesNotMatch(prompt, /전체 원본 지침/);
});

test("buildRepairPrompt sizes an appended Solar sentence from the byte shortfall", () => {
    const prompt = buildRepairPrompt({
        text: `${"가".repeat(150)}함.`,
        issues: [{ code: "under_min_bytes", message: "목표 byte 미달" }],
        sourcePrompt: "환경 문제 탐구",
        targetChars: 236,
        maxTargetBytes: 600,
        minTargetBytes: 510,
        mode: "record",
        preserveTextOnLengthRepair: true,
    });

    assert.match(prompt, /Missing bytes: 56byte/);
    assert.match(prompt, /19-28 Korean visible characters/);
    assert.doesNotMatch(prompt, /204-236 Korean visible characters/);
});

test("buildRepairPrompt keeps the existing repair behavior by default", () => {
    const prompt = buildRepairPrompt({
        text: "자료를 조사하고 결과를 발표함.",
        issues: [{ code: "under_min_bytes", message: "목표 byte 미달" }],
        sourcePrompt: "환경 문제 탐구",
        targetChars: 589,
        maxTargetBytes: 1500,
        minTargetBytes: 1275,
        mode: "record",
    });

    assert.match(prompt, /의미는 유지하되 규칙에 맞게 다시 작성/);
    assert.doesNotMatch(prompt, /문장을 삭제하거나 요약하거나 축약하지 말고/);
});

test("generateWithSilentValidation sanitizes a valid first response without another API call", async () => {
    let calls = 0;
    const result = await generateWithSilentValidation({
        prompt: "과세특을 작성하세요.",
        minTargetChars: 0,
        targetChars: 180,
        mode: "record",
        maxRepairAttempts: 1,
        generateOnce: async () => {
            calls += 1;
            return "학생은 토론 활동에서 근거를 비교하고 핵심을 정리한다. 전체 서술은 현재형으로 작성함.";
        },
    });

    assert.equal(calls, 1);
    assert.equal(result.text, "토론 활동에서 근거를 비교하고 핵심을 정리함.");
    assert.equal(result.validation.ok, true);
});

test("generateWithSilentValidation applies required and banned terms before retrying", async () => {
    let calls = 0;
    const result = await generateWithSilentValidation({
        prompt: "과세특을 작성하세요.",
        minTargetChars: 0,
        targetChars: 180,
        mode: "record",
        requiredTerms: ["근거 확인"],
        bannedTerms: ["완벽함"],
        maxRepairAttempts: 1,
        generateOnce: async () => {
            calls += 1;
            return "토론 활동에서 완벽함을 추구하며 찬반 근거를 비교함.";
        },
    });

    assert.equal(calls, 1);
    assert.match(result.text, /^근거 확인을 바탕으로/);
    assert.doesNotMatch(result.text, /완벽함/);
    assert.equal(result.validation.ok, true);
});

test("generateWithSilentValidation normalizes past connective forms before retrying", async () => {
    let calls = 0;
    const result = await generateWithSilentValidation({
        prompt: "과세특을 작성하세요.",
        minTargetChars: 0,
        targetChars: 180,
        mode: "record",
        maxRepairAttempts: 1,
        generateOnce: async () => {
            calls += 1;
            return "문법 개념 적용에 반복적인 안내가 필요했으나 예문을 분류함.";
        },
    });

    assert.equal(calls, 1);
    assert.equal(result.text, "문법 개념 적용에 반복적인 안내가 필요하나 예문을 분류함.");
    assert.equal(result.validation.ok, true);
});

test("generateWithSilentValidation completes common memo-style record endings", async () => {
    let calls = 0;
    const result = await generateWithSilentValidation({
        prompt: "동아리 특기사항을 작성하세요.",
        minTargetChars: 0,
        targetChars: 180,
        mode: "record",
        maxRepairAttempts: 1,
        generateOnce: async () => {
            calls += 1;
            return "캠페인 실천 항목 조사 수행 측정값 비교 토의에 참여 발표 자료 구성과 질의응답 준비 발표 순서 조정";
        },
    });

    assert.equal(calls, 1);
    assert.equal(
        result.text,
        "캠페인 실천 항목 조사 수행함. 측정값 비교 토의에 참여함. 발표 자료 구성과 질의응답 준비함. 발표 순서 조정함.",
    );
    assert.equal(result.validation.ok, true);
});

test("generateWithSilentValidation preserves normal preparation phrases", async () => {
    const result = await generateWithSilentValidation({
        prompt: "행동특성을 작성하세요.",
        minTargetChars: 0,
        targetChars: 180,
        mode: "record",
        maxRepairAttempts: 0,
        generateOnce: async () => "체육대회 준비 중 양쪽 의견을 차분히 전달함. 발표 준비 과정에서 자료를 점검함.",
    });

    assert.equal(result.text, "체육대회 준비 중 양쪽 의견을 차분히 전달함. 발표 준비 과정에서 자료를 점검함.");
    assert.equal(result.validation.ok, true);
});

test("generateWithSilentValidation retries before returning final output when length-only acceptance is disabled", async () => {
    let calls = 0;
    const result = await generateWithSilentValidation({
        prompt: "원본 프롬프트",
        acceptLengthOnlyResult: false,
        minTargetBytes: 1350,
        minTargetChars: 0,
        targetChars: 490,
        mode: "record",
        maxRepairAttempts: 1,
        generateOnce: async () => {
            calls += 1;
            return "공의 궤적을 예측하고 드리블 방향을 조절함.";
        },
    });

    assert.equal(calls, 2);
    assert.equal(result.acceptedWithValidationWarning, true);
    assert.deepEqual(result.validation.issues.map((issue) => issue.code), ["under_min_bytes"]);
});

test("strict length repair keeps the longest reviewed text if a later repair fails", async () => {
    const action = "친구의 고민을 끝까지 들어 줌.";
    const interpretation = "친구의 마음을 살피는 공감 능력이 드러남.";
    const prompts = [];
    const result = await generateWithSilentValidation({
        prompt: "행동특성을 작성하세요.",
        lengthRepairFacts: "친구 고민 끝까지 들어 줌",
        mode: "record",
        strictFacts: true,
        acceptLengthOnlyResult: false,
        preserveTextOnLengthRepair: true,
        preferBestCandidateOnFailure: true,
        minTargetBytes: 765,
        maxTargetBytes: 900,
        maxRepairAttempts: 2,
        checkRepetition: async (text, options) => options?.sourceFacts
            ? { missingLayers: [{ keyword: "친구 고민", layer: text.includes(interpretation) ? "meaning" : "attitude" }] }
            : { pairs: [] },
        generateOnce: async (prompt, { attempt }) => {
            prompts.push(prompt);
            if (attempt === 0) return action;
            if (attempt === 1) return interpretation;
            throw new Error("Solar 사실 대조 실패");
        },
    });

    assert.equal(result.attempts, 3);
    assert.match(prompts[1], /친구 고민: 드러난 태도·역량/);
    assert.ok(prompts[2].includes(interpretation));
    assert.equal(result.text, `${action} ${interpretation}`);
    assert.equal(result.acceptedWithLengthWarning, true);
});

test("strict review keeps the longest candidate after removing repeated sentences", async () => {
    const reviewedText = "학급 회계를 맡아 영수증을 날짜별로 정리함. 기록을 관리하는 데 필요한 정확성과 책임감을 보임. 친구의 고민을 끝까지 들어 주며 상대를 존중하는 태도를 보임.";
    const shortText = reviewedText.split(". ")[0] + ".";
    const repeated = " 회계 담당으로서 영수증을 날짜마다 맞추어 정리하는 일을 함.";
    const result = await generateWithSilentValidation({
        prompt: "행발 원본",
        targetChars: 350,
        minTargetBytes: 765,
        maxTargetBytes: 900,
        acceptLengthOnlyResult: false,
        preferBestCandidateOnFailure: true,
        strictFacts: true,
        maxRepairAttempts: 1,
        checkRepetition: async (text) => {
            if (!text.includes(repeated)) return { pairs: [] };
            const count = text.split(". ").length;
            return { pairs: [[1, count]] };
        },
        generateOnce: async (_, { attempt }) => attempt === 0
            ? { text: shortText, reviewedText: reviewedText + repeated }
            : { text: shortText, reviewedText: shortText },
    });

    assert.equal(result.attempts, 2);
    assert.equal(result.text, reviewedText);
    assert.deepEqual(result.validation.issues.map(({ code }) => code), ["under_min_bytes"]);
});

test("strict length repair stops while short when all layers remain after repetition cleanup", async () => {
    const text = "영수증을 날짜별로 정리하며 꼼꼼한 태도를 보임. 기록은 학급 회계의 신뢰를 높이는 데 도움이 됨.";
    const repeated = " 영수증을 날짜마다 빠짐없이 정리하는 꼼꼼함을 보임.";
    let attempts = 0;
    let checkedText;
    const result = await generateWithSilentValidation({
        prompt: "행발 원본",
        lengthRepairFacts: "영수증 날짜별 정리",
        targetChars: 350,
        minTargetBytes: 765,
        maxTargetBytes: 900,
        acceptLengthOnlyResult: false,
        preserveTextOnLengthRepair: true,
        strictFacts: true,
        maxRepairAttempts: 2,
        checkRepetition: async (candidate, options) => {
            if (!options?.sourceFacts) return { pairs: [[1, 3]] };
            checkedText = candidate;
            return { missingLayers: [] };
        },
        generateOnce: async () => {
            attempts += 1;
            return { text: text + repeated, reviewedText: text + repeated };
        },
    });

    assert.equal(attempts, 1);
    assert.equal(checkedText, text);
    assert.equal(result.text, text);
    assert.deepEqual(result.validation.issues.map(({ code }) => code), ["under_min_bytes"]);
});

test("strict fact-reviewed generation refuses an unchecked-only candidate", async () => {
    await assert.rejects(generateWithSilentValidation({
        prompt: "행발 원본",
        strictFacts: true,
        minTargetChars: 0,
        maxRepairAttempts: 0,
        generateOnce: async () => ({ text: "활동에 적극적으로 참여함.", reviewedText: null }),
    }), /사실 대조와 검증을 통과한 본문/);
});

test("strict style retries keep the longer reviewed candidate and leave the default validator unchanged", async () => {
    const reviewedText = "자료를 비교하는 정확성이 드러남. 친구의 설명을 끝까지 듣는 태도가 드러남. 다양한 관점을 존중하는 태도가 드러남.";
    const revised = "자료를 비교하며 차이를 정확히 살피는 모습을 보임.";
    const result = await generateWithSilentValidation({
        prompt: "행발 원본",
        targetChars: 350,
        minTargetBytes: 1,
        maxTargetBytes: 900,
        acceptLengthOnlyResult: false,
        preserveTextOnLengthRepair: true,
        strictFacts: true,
        maxRepairAttempts: 2,
        generateOnce: async (prompt, { attempt }) => {
            if (attempt === 0) return { text: reviewedText, reviewedText };
            assert.match(prompt, /같은 상투 구절 반복/);
            assert.doesNotMatch(prompt, /기존 본문은 시스템이 유지합니다/);
            return { text: revised, reviewedText: revised };
        },
    });

    assert.equal(result.attempts, 2);
    assert.equal(result.text, reviewedText);
    assert.deepEqual(result.validation.issues.map(({ code }) => code), ["repeated_stock_phrase"]);
    assert.equal(validateGeneratedText(reviewedText, { minTargetChars: 0 }).ok, true);
});

test("strict review excludes full text that exceeds a hard limit and an unchecked fallback", async () => {
    const text = "친구의 고민을 끝까지 들어 줌.";
    const overLimit = text + " " + "공동체에서 신뢰를 높이는 경청의 태도를 보임. ".repeat(4).trim();
    const result = await generateWithSilentValidation({
        prompt: "행발 원본",
        targetChars: 350,
        minTargetBytes: 85,
        maxTargetBytes: 110,
        acceptLengthOnlyResult: false,
        strictFacts: true,
        maxRepairAttempts: 1,
        generateOnce: async (_, { attempt }) => attempt === 0
            ? { text, reviewedText: overLimit }
            : { text: "친구의 고민을 끝까지 들어 주며 관계에서 마음을 편히 표현할 수 있는 분위기를 만드는 데 도움을 줌.", reviewedText: null },
    });

    assert.equal(result.text, text);
    assert.ok(Buffer.byteLength(result.text) <= 110);
});

test("generateWithSilentValidation returns generated text when repairs still leave validation warnings", async () => {
    // Given
    let calls = 0;

    // When
    const result = await generateWithSilentValidation({
        prompt: "원본 프롬프트",
        acceptLengthOnlyResult: false,
        minTargetBytes: 1350,
        minTargetChars: 0,
        targetChars: 490,
        mode: "record",
        maxRepairAttempts: 1,
        requiredContentGroups: [{ label: "개인별 활동", terms: ["반론 근거 표"] }],
        generateOnce: async () => {
            calls += 1;
            return "공의 궤적을 예측하고 드리블 방향을 조절함.";
        },
    });

    // Then
    assert.equal(calls, 2);
    assert.equal(result.text, "공의 궤적을 예측하고 드리블 방향을 조절함.");
    assert.equal(result.acceptedWithValidationWarning, true);
    assert.deepEqual(
        result.validation.issues.map((issue) => issue.code),
        ["under_min_bytes", "missing_required_content"],
    );
});

test("generateWithSilentValidation accumulates newly created Solar sentences during length repair", async () => {
    // Given
    const responses = [
        "기후 변화가 생태계에 미치는 영향을 조사하고 근거를 정리함.",
        "반론 근거 표를 직접 만들어 발표하고 친구 질문에 근거를 들어 답변함.",
    ];
    let calls = 0;

    // When
    const result = await generateWithSilentValidation({
        prompt: "공통 활동과 개인별 활동을 모두 반영하세요.",
        acceptLengthOnlyResult: false,
        preserveTextOnLengthRepair: true,
        minTargetBytes: 150,
        maxTargetBytes: 600,
        minTargetChars: 0,
        targetChars: 236,
        mode: "record",
        maxRepairAttempts: 1,
        generateOnce: async () => responses[calls++],
    });

    // Then
    assert.equal(calls, 2);
    assert.equal(
        result.text,
        "기후 변화가 생태계에 미치는 영향을 조사하고 근거를 정리함. 반론 근거 표를 직접 만들어 발표하고 친구 질문에 근거를 들어 답변함.",
    );
    assert.equal(result.validation.ok, true);
});

test("generateWithSilentValidation returns sanitized final text when final validation passes", async () => {
    const result = await generateWithSilentValidation({
        prompt: "원본 프롬프트",
        acceptLengthOnlyResult: false,
        targetChars: 120,
        minTargetChars: 0,
        mode: "record",
        maxRepairAttempts: 0,
        forbiddenTerms: ["학생은"],
        generateOnce: async () => "학생은 발표 활동에서 근거 자료를 정리하고 의견을 논리적으로 제시함.",
    });

    assert.equal(result.text, "발표 활동에서 근거 자료를 정리하고 의견을 논리적으로 제시함.");
    assert.equal(result.validation.ok, true);
});

test("generateWithSilentValidation can accept generation before length-only repair", async () => {
    let calls = 0;

    const result = await generateWithSilentValidation({
        prompt: "원본 프롬프트",
        minTargetBytes: 900,
        minTargetChars: 0,
        targetChars: 490,
        mode: "record",
        maxRepairAttempts: 1,
        generateOnce: async () => {
            calls += 1;
            return "공의 궤적을 예측하고 드리블 방향을 조절함.";
        },
    });

    assert.equal(calls, 1);
    assert.equal(result.acceptedWithLengthWarning, true);
    assert.equal(result.validation.ok, false);
    assert.ok(result.validation.issues.every((issue) => issue.code === "under_min_bytes"));
});

test("generateWithSilentValidation returns short incomplete output after repair attempts", async () => {
    let calls = 0;

    const result = await generateWithSilentValidation({
        prompt: "원본 프롬프트",
        minTargetBytes: 900,
        minTargetChars: 0,
        targetChars: 490,
        mode: "record",
        maxRepairAttempts: 1,
        generateOnce: async () => {
            calls += 1;
            return "공의 궤적을 예측하고 드리블 방향을 조절하는 태도";
        },
    });

    assert.equal(calls, 2);
    assert.equal(result.acceptedWithValidationWarning, true);
    assert.equal(result.text, "공의 궤적을 예측하고 드리블 방향을 조절하는 태도.");
    assert.deepEqual(
        result.validation.issues.map((issue) => issue.code),
        ["under_min_bytes", "incomplete_sentence"],
    );
});

test("generateWithSilentValidation keeps the best invalid candidate when requested", async () => {
    const outputs = [
        "자료 조사 활동에서 핵심 정보를 선별하여 충실히 수행함. 조사 근거를 비교하고 내용을 체계적으로 정리함.",
        "자료 조사함.",
    ];

    const result = await generateWithSilentValidation({
        prompt: "자료 조사",
        generateOnce: async () => outputs.shift(),
        targetChars: 300,
        minTargetBytes: 500,
        maxTargetBytes: 600,
        maxRepairAttempts: 1,
        preferBestCandidateOnFailure: true,
        acceptLengthOnlyResult: false,
    });

    assert.match(result.text, /핵심 정보를 선별하여 충실히 수행함/);
});

test("record validation catches grade descriptions copied into the draft", () => {
    for (const leaked of [
        "물의 끓는점을 관찰하며 잘 해냄 기조를 유지하며 결과를 완성함.",
        "참여 과정·자료 정리·협력 태도가 드러나게 하며 활동에 참여함.",
    ]) {
        const validation = validateGeneratedText(leaked, { targetChars: 300, mode: "record" });
        assert.ok(validation.issues.some(({ code }) => code === "prompt_leak"), leaked);
    }
    const clean = validateGeneratedText("물의 끓는점을 관찰하며 온도 변화를 기록하는 과정에서 성실한 태도가 드러남.", { targetChars: 300, mode: "record" });
    assert.equal(clean.issues.some(({ code }) => code === "prompt_leak"), false);
});

test("record finalization keeps '~다 주며' connectives instead of inserting a period", () => {
    const helping = finalizeGeneratedText("아픈 친구를 보건실까지 직접 데려다 주며 배려심이 드러남. 필요한 자료를 가져다 놓으며 준비를 도움.", 300, 900, "record");
    assert.match(helping, /데려다 주며/);
    assert.match(helping, /가져다 놓으며/);
    assert.doesNotMatch(helping, /데려다\.|가져다\./);
});

test("redactForbiddenTerms removes only full student names and keeps ordinary words", () => {
    // 두 글자 이름은 일반 단어(하나, 보람)와 겹치므로 지우지 않는다.
    assert.equal(redactForbiddenTerms("하나의 주제를 정해 보람을 느낌.", ["하나", "보람"]), "하나의 주제를 정해 보람을 느낌.");
    assert.equal(redactForbiddenTerms("김민수가 개인정보 보호 캠페인을 함.", ["김민수"]), "가 개인정보 보호 캠페인을 함.");
});

test("repetition cleanup keeps sentences whose removal drops a required activity", async () => {
    const draft = "상권 조사 활동에서 주도적으로 탐구하는 태도가 돋보임. 인구 조사 활동에서 주도적으로 탐구하는 태도가 돋보임.";
    const result = await generateWithSilentValidation({
        prompt: "원본",
        mode: "record",
        targetChars: 300,
        minTargetChars: 0,
        requiredContentGroups: [{ label: "활동1", terms: ["상권 조사"] }, { label: "활동2", terms: ["인구 조사"] }],
        generateOnce: async () => draft,
    });
    assert.match(result.text, /인구 조사/);
});

test("last-attempt repetition cleanup does not return text shorter than an earlier length-only result", async () => {
    const long = "자료를 표로 정리함. 업종별 매출을 비교함. 그래프 색을 바꿔 다시 그림. 발표 질문에 근거를 들어 답함.";
    let calls = 0;
    const result = await generateWithSilentValidation({
        prompt: "원본",
        mode: "record",
        targetChars: 589,
        maxTargetBytes: 1500,
        minTargetBytes: 1275,
        maxRepairAttempts: 1,
        acceptLengthOnlyResult: false,
        checkRepetition: async () => (calls++ === 0 ? { pairs: [] } : { pairs: [[1, 2], [1, 3], [1, 4]] }),
        generateOnce: async () => long,
    });
    assert.ok(Buffer.byteLength(result.text) >= Buffer.byteLength(long) - 1);
});

test("length-repair candidates drop list markers and labels", async () => {
    let attempt = 0;
    const result = await generateWithSilentValidation({
        prompt: "원본",
        mode: "record",
        targetChars: 589,
        maxTargetBytes: 1500,
        minTargetBytes: 300,
        maxRepairAttempts: 1,
        acceptLengthOnlyResult: false,
        preserveTextOnLengthRepair: true,
        generateOnce: async () => (attempt++ === 0
            ? "자료를 표로 정리함."
            : "- 업종별 매출을 피벗 테이블로 비교함.\n후보 2: **그래프 색을 바꿔 다시 그려 차이를 드러냄.**"),
    });
    assert.doesNotMatch(result.text, /(^|\s)-\s|후보|\*\*/);
});
