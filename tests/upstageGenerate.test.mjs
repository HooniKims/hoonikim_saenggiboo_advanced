import test from "node:test";
import assert from "node:assert/strict";

import { POST } from "../app/api/upstage-generate/route.js";
import { STRICT_LENGTH_REPAIR_PREFIX } from "../utils/generationHarness.js";

function jsonRequest(body) {
    return new Request("http://localhost/api/upstage-generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
    });
}

function restoreEnv(name, value) {
    if (value === undefined) {
        delete process.env[name];
    } else {
        process.env[name] = value;
    }
}

test("Upstage route asks for UPSTAGE_API_KEY when the env key is empty", async () => {
    const originalApiKey = process.env.UPSTAGE_API_KEY;
    delete process.env.UPSTAGE_API_KEY;

    try {
        const response = await POST(jsonRequest({
            prompt: "과세특 본문을 작성하세요.",
            targetChars: 490,
        }));
        const data = await response.json();

        assert.equal(response.status, 400);
        assert.match(data.error, /UPSTAGE_API_KEY/);
    } finally {
        restoreEnv("UPSTAGE_API_KEY", originalApiKey);
    }
});

test("Upstage route sends Solar Pro 4 in direct response mode with strict-fact instructions when checked", async () => {
    const originalFetch = globalThis.fetch;
    const originalApiKey = process.env.UPSTAGE_API_KEY;
    const originalApiUrl = process.env.UPSTAGE_API_URL;
    const originalModel = process.env.UPSTAGE_MODEL;
    const originalEffort = process.env.UPSTAGE_REASONING_EFFORT;
    const originalMaxTokens = process.env.UPSTAGE_MAX_TOKENS;
    let requestUrl = "";
    let requestHeaders = null;
    let requestBody = null;

    process.env.UPSTAGE_API_KEY = "upstage-test-key";
    delete process.env.UPSTAGE_API_URL;
    delete process.env.UPSTAGE_MODEL;
    delete process.env.UPSTAGE_REASONING_EFFORT;
    delete process.env.UPSTAGE_MAX_TOKENS;

    globalThis.fetch = async (url, options) => {
        requestUrl = url;
        requestHeaders = options.headers;
        requestBody = JSON.parse(options.body);
        return Response.json({
            choices: [
                {
                    message: { content: "자료 조사 과정에서 핵심 정보를 정리하고 발표함." },
                },
            ],
        });
    };

    try {
        const response = await POST(jsonRequest({
            prompt: "과세특 본문을 작성하세요.",
            additionalInstructions: "개인별 수행 내용을 기준으로 작성",
            targetChars: 490,
            strictFacts: true,
        }));
        const data = await response.json();

        assert.equal(response.status, 200);
        assert.equal(data.model, "solar-pro4");
    } finally {
        globalThis.fetch = originalFetch;
        restoreEnv("UPSTAGE_API_KEY", originalApiKey);
        restoreEnv("UPSTAGE_API_URL", originalApiUrl);
        restoreEnv("UPSTAGE_MODEL", originalModel);
        restoreEnv("UPSTAGE_REASONING_EFFORT", originalEffort);
        restoreEnv("UPSTAGE_MAX_TOKENS", originalMaxTokens);
    }

    assert.equal(requestUrl, "https://api.upstage.ai/v1/chat/completions");
    assert.equal(requestHeaders.Authorization, "Bearer upstage-test-key");
    assert.equal(requestBody.model, "solar-pro4");
    assert.equal(requestBody.max_tokens, 4096);
    assert.equal(requestBody.reasoning_effort, "none");
    assert.equal(requestBody.temperature, 0.1);
    assert.equal(requestBody.stream, false);
    assert.match(requestBody.messages[0].content, /현재형 명사 종결어미/);
    assert.match(requestBody.messages[0].content, /과목명\/프로그램명\/동아리명을 출력에 절대 포함하지 않음/);
    assert.match(requestBody.messages[0].content, /입력된 모든 활동 내용을 빠짐없이 반영/);
    assert.match(requestBody.messages[0].content, /문장이 끝나면 마침표\(\.\)를 찍고 한 칸 띄우며/);
    assert.match(requestBody.messages[0].content, /오직 본문 텍스트만 출력/);
    assert.match(requestBody.messages[0].content, /【최우선 지침】[\s\S]*개인별 수행 내용을 기준으로 작성/);
    assert.match(requestBody.messages[0].content, /지침 충돌[\s\S]*설명하지/);
    assert.match(requestBody.messages[0].content, /주의[\s\S]*시스템 오류[\s\S]*재작성 요청/);
    assert.match(requestBody.messages[0].content, /키워드에 없는 새 활동, 도구, 결과, 수치는 덧붙이지 않음/);
    assert.match(requestBody.messages[0].content, /활동별로 입력 순서를 지키고, 구체적인 수행과 성취 수준을 같은 활동에 연결/);
    assert.match(requestBody.messages[0].content, /분량 보정에서 새 문장만 요청하면 기존 본문을 다시 쓰지 않습니다/);
    assert.match(requestBody.messages[0].content, /검색 자료.*학생이 직접 한 활동의 근거로 삼지 않습니다/);
    assert.match(requestBody.messages[1].content, /^\[최우선 규칙\].*개인별 수행 내용을 기준으로 작성/s);
    assert.match(requestBody.messages[1].content, /\[다시 한번 강조\].*개인별 수행 내용을 기준으로 작성$/s);
});

test("Upstage route sends Solar Mini 4.5 with reasoning turned off", async () => {
    const originalFetch = globalThis.fetch;
    const originalApiKey = process.env.UPSTAGE_API_KEY;
    const originalModel = process.env.UPSTAGE_MODEL;
    const originalEffort = process.env.UPSTAGE_REASONING_EFFORT;
    const originalMaxTokens = process.env.UPSTAGE_MAX_TOKENS;
    const originalTemperature = process.env.UPSTAGE_TEMPERATURE;
    let requestBody = null;

    process.env.UPSTAGE_API_KEY = "upstage-test-key";
    process.env.UPSTAGE_MODEL = "solar-pro4";
    process.env.UPSTAGE_REASONING_EFFORT = "low";
    delete process.env.UPSTAGE_MAX_TOKENS;
    process.env.UPSTAGE_TEMPERATURE = "0.1";

    globalThis.fetch = async (_url, options) => {
        requestBody = JSON.parse(options.body);
        return Response.json({
            choices: [
                {
                    message: { content: "자료를 비교하고 근거를 정리하여 발표함." },
                    finish_reason: "stop",
                },
            ],
        });
    };

    try {
        const response = await POST(jsonRequest({
            prompt: "과세특 본문을 작성하세요.",
            targetChars: 490,
            model: "solar-mini-4-5-preview",
        }));
        const data = await response.json();

        assert.equal(response.status, 200);
        assert.equal(data.model, "solar-mini-4-5-preview");
    } finally {
        globalThis.fetch = originalFetch;
        restoreEnv("UPSTAGE_API_KEY", originalApiKey);
        restoreEnv("UPSTAGE_MODEL", originalModel);
        restoreEnv("UPSTAGE_REASONING_EFFORT", originalEffort);
        restoreEnv("UPSTAGE_MAX_TOKENS", originalMaxTokens);
        restoreEnv("UPSTAGE_TEMPERATURE", originalTemperature);
    }

    assert.equal(requestBody.model, "solar-mini-4-5-preview");
    assert.equal(requestBody.max_tokens, 16384);
    assert.equal(requestBody.reasoning_effort, "none");
    assert.equal(requestBody.temperature, 0.1);
    assert.equal(requestBody.top_p, undefined);
});

function mockReviewResponses(t, replies) {
    const originalApiKey = process.env.UPSTAGE_API_KEY;
    process.env.UPSTAGE_API_KEY = "upstage-test-key";
    t.after(() => restoreEnv("UPSTAGE_API_KEY", originalApiKey));
    const calls = [];
    t.mock.method(globalThis, "fetch", async (_url, options) => {
        const reply = replies[calls.length];
        calls.push(JSON.parse(options.body));
        assert.notEqual(reply, undefined, "unexpected upstream call");
        return reply instanceof Response ? reply : Response.json({ choices: [{ message: { content: reply } }] });
    });
    return calls;
}

for (const model of ["solar-pro4", "solar-mini-4-5-preview"]) test(`${model} applies only the cited sentence edits in order`, async (t) => {
    const sourceFacts = ["종이컵과 금속컵의 온도를 비교함."];
    const sentences = [
        "종이컵과 금속컵의 온도를 비교하고 금속컵이 더 빨리 식는다고 결론을 내림.",
        "이 모습에서 비교할 대상을 구별하는 이해가 드러남.",
        "결과를 동료와 토의함.",
        "비교하는 태도는 현상을 체계적으로 파악하는 바탕이 됨.",
    ];
    const draft = sentences.join(" ");
    const calls = mockReviewResponses(t, [draft, JSON.stringify({ remove: [3], replace: { 1: sourceFacts[0] } })]);
    const response = await POST(jsonRequest({
        prompt: "비교 활동을 기술하세요.",
        sourceFacts,
        model,
        targetChars: 300,
        strictFacts: true,
    }));
    const expected = [sourceFacts[0], sentences[1], sentences[3]].join(" ");

    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
        result: expected,
        model,
        factReview: { draftBytes: Buffer.byteLength(draft), reviewedBytes: Buffer.byteLength(expected), method: "sentences" },
        reviewedText: expected,
    });
    assert.equal(calls.length, 2);
    assert.equal(calls[1].model, model);
    assert.equal(calls[1].reasoning_effort, "none");
    assert.deepEqual(JSON.parse(calls[1].messages[1].content), {
        sourceFacts,
        mustKeep: [],
        sentences: sentences.map((text, index) => ({ number: index + 1, text })),
    });
    assert.match(calls[1].messages[0].content, /해석·역량·태도·의미·성장 기대 문장은 그대로 둡니다/);
    assert.match(calls[1].messages[0].content, /방법·절차·준비 과정·산출물도 사실/);
    assert.match(calls[1].messages[0].content, /분류 기준을 세웠다고 쓰지 않습니다/);
    assert.match(calls[1].messages[0].content, /검토 결과는 JSON만 출력/);
});

test("a length repair rejects only replacements that lose a grade phrase", async (t) => {
    const sourceFacts = ["열의 이동 실험에서 온도 변화를 기록함"];
    const original = "온도 변화를 기록하는 관찰 역량이 돋보임.";
    const mixed = "온도 변화를 기록하고 실험 결과를 발표하는 수행에서 향상이 기대됨.";
    const corrected = "온도 변화를 기록하는 수행에서 향상이 기대됨.";
    const calls = mockReviewResponses(t, [`${original} ${mixed}`, JSON.stringify({
        remove: [], replace: { 1: "온도를 기록하는 능력이 드러남.", 2: corrected },
    })]);
    const response = await POST(jsonRequest({
        prompt: `${STRICT_LENGTH_REPAIR_PREFIX} 새 역량·태도 문장만 제시하세요.`,
        sourceFacts,
        keepTerms: ["돋보", "향상이 기대", "개별 지도"],
        model: "solar-pro4",
        targetChars: 300,
        strictFacts: true,
    }));

    assert.equal(response.status, 200);
    assert.equal((await response.json()).result, `${original} ${corrected}`);
    assert.equal(calls.length, 2);
    assert.doesNotMatch(calls[0].messages[0].content, /의미·성장을 문장에 자연스럽게 엮음/);
    assert.deepEqual(JSON.parse(calls[1].messages[1].content).mustKeep, ["돋보", "향상이 기대"]);
    assert.match(calls[1].messages[0].content, /보정 초안도 받은 문장만 대조/);
});

test("an invalid sentence review invokes one full review", async (t) => {
    const observed = "영수증을 날짜별로 정리함. 이 모습에서 꼼꼼함이 드러남.";
    const draft = `${observed} 동료와 회계 장부를 검토함.`;
    const calls = mockReviewResponses(t, [draft, "invalid JSON", observed]);
    const response = await POST(jsonRequest({
        prompt: "행발을 작성하세요.",
        sourceFacts: ["영수증을 날짜별로 정리함"],
        strictFacts: true,
    }));

    assert.equal(response.status, 200);
    const data = await response.json();
    assert.equal(data.result, observed);
    assert.equal(data.factReview.method, "rewrite");
    assert.equal(calls.length, 3);
    assert.equal(JSON.parse(calls[2].messages[1].content).draft, draft);
    assert.match(calls[2].messages[0].content, /한 문단의 교정 본문만 출력/);
});

test("a replacement that grows the draft sentence falls back to the full review", async (t) => {
    const draft = "영수증을 날짜별로 정리함. 이러한 모습에서 꼼꼼함이 드러남.";
    const invalid = JSON.stringify({
        remove: [], replace: { 1: "영수증을 날짜별로 정리하고 동료와 함께 회계 장부를 검토함." },
    });
    const calls = mockReviewResponses(t, [draft, invalid, draft]);
    const response = await POST(jsonRequest({
        prompt: "행발을 작성하세요.",
        sourceFacts: ["영수증을 날짜별로 정리함"],
        strictFacts: true,
    }));

    assert.equal(response.status, 200);
    const data = await response.json();
    assert.equal(calls.length, 3);
    assert.equal(data.factReview.method, "rewrite");
    assert.equal(data.result, "영수증을 날짜별로 정리함. 이 모습에서 꼼꼼함이 드러남.");
});

test("a failed sentence review keeps the draft if the full review loses over forty percent", async (t) => {
    const draft = "영수증을 날짜별로 정리함. 이 모습에서 꼼꼼함과 책임감이 드러남. 정확성은 학급에서 신뢰를 쌓는 바탕이 됨.";
    const calls = mockReviewResponses(t, [draft, new Response(null, { status: 503 }), "영수증을 정리함."]);
    const warning = t.mock.method(console, "warn", () => {});
    const response = await POST(jsonRequest({
        prompt: "행발을 작성하세요.",
        sourceFacts: ["영수증을 날짜별로 정리함"],
        strictFacts: true,
    }));

    assert.equal(response.status, 200);
    const data = await response.json();
    assert.equal(data.result, draft);
    assert.equal(data.factReview.method, "draft");
    assert.equal(data.reviewedText, undefined);
    assert.equal(data.factReview.reviewedBytes, Buffer.byteLength(draft));
    assert.equal(calls.length, 3);
    assert.match(warning.mock.calls[0].arguments[0], /초안의 60% 미만/);
});

test("removing all unsupported sentences yields an empty checked candidate for repair", async (t) => {
    const calls = mockReviewResponses(t, ["발표 대회에서 수상함.", '{"remove":[1],"replace":{}}']);
    const response = await POST(jsonRequest({
        prompt: "행발을 작성하세요.",
        sourceFacts: ["영수증을 날짜별로 정리함"],
        strictFacts: true,
    }));

    assert.equal(response.status, 200);
    const data = await response.json();
    assert.equal(data.result, "");
    assert.equal(data.factReview.reviewedBytes, 0);
    assert.equal(calls.length, 2);
});

test("Upstage route uses the dedicated polite letter system message for home letters", async () => {
    const originalFetch = globalThis.fetch;
    const originalApiKey = process.env.UPSTAGE_API_KEY;
    let requestBody = null;

    process.env.UPSTAGE_API_KEY = "upstage-test-key";

    globalThis.fetch = async (_url, options) => {
        requestBody = JSON.parse(options.body);
        return Response.json({
            choices: [
                {
                    message: { content: "학교생활을 성실하게 수행했으며 방학 동안 건강한 생활 리듬을 이어가기를 바랍니다." },
                },
            ],
        });
    };

    try {
        const response = await POST(jsonRequest({
            prompt: "가정통신문을 작성하세요.",
            targetChars: 490,
            outputType: "letter",
        }));

        assert.equal(response.status, 200);
    } finally {
        globalThis.fetch = originalFetch;
        restoreEnv("UPSTAGE_API_KEY", originalApiKey);
    }

    const systemMessage = requestBody.messages[0].content;
    assert.match(systemMessage, /학기말 가정통신문 작성 전문가/);
    assert.match(systemMessage, /경어체/);
    assert.match(systemMessage, /학교생활을 성실하게 수행한 내용은 과거 경어체/);
    assert.match(systemMessage, /입력된 키워드는 방학 조언 영역으로 사용/);
    assert.match(systemMessage, /학업 계획, 건강한 생활 리듬, 친구와의 배려 있는 관계, 가족과의 대화나 지지 중 최소 세 가지 이상/);
    assert.doesNotMatch(systemMessage, /학교생활기록부와 가정통신문 작성을 도와줍니다/);
});

test("Upstage route replaces contradictory byte instructions and normalizes record punctuation", async () => {
    const originalFetch = globalThis.fetch;
    const originalApiKey = process.env.UPSTAGE_API_KEY;
    let requestBody = null;

    process.env.UPSTAGE_API_KEY = "upstage-test-key";
    globalThis.fetch = async (_url, options) => {
        requestBody = JSON.parse(options.body);
        return Response.json({
            choices: [
                {
                    message: { content: "자료에 관심을 보였으나 자료를 조사했으며 (A) 결과를 발표함\n\n(1497byte / 678자)" },
                },
            ],
        });
    };

    try {
        const response = await POST(jsonRequest({
            prompt: `과세특 본문을 작성하세요.

<분량 제한>
전체 byte: 1500byte 이하 (초과 불가)
목표 byte: 1275byte ~ 1500byte
Target visible length: write 648-677 Korean visible characters for the 1500byte setting.
작성 분량 참고: 한글 기준 약 500자 안팎

작성 방법:
1. 최종 출력은 선택한 byte 제한의 85% 이상을 목표로 작성
2. 문장이 끝나면 마침표를 작성

입력된 활동에서 확인되는 내용만 사용함

<출력 형식>
오직 본문만 출력`,
            targetChars: 589,
            strictFacts: true,
        }));
        const data = await response.json();

        assert.equal(response.status, 200);
        assert.equal(data.result, "자료에 관심을 보이나 자료를 조사하며 결과를 발표함.");
    } finally {
        globalThis.fetch = originalFetch;
        restoreEnv("UPSTAGE_API_KEY", originalApiKey);
    }

    const userMessage = requestBody.messages[1].content;
    assert.doesNotMatch(userMessage, /1500byte|1275byte|Target visible length/);
    assert.match(userMessage, /본문은 559~571자 정도를 목표/);
    assert.match(userMessage, /글자수나 byte 수치를 직접 계산하거나 출력하지 않음/);
    assert.match(userMessage, /키워드의 행동.*역량·태도.*의미·성장/);
    assert.match(userMessage, /문장 안에 자연스럽게 엮고 입력에 적힌 시기와 변화도 반영/);
    assert.match(userMessage, /모두 다룬 뒤에는 목표보다 짧아도 됨/);
    assert.doesNotMatch(userMessage, /다른 역량을.*추가/);
    assert.doesNotMatch(userMessage, /목표에 못 미쳐도 마침/);
    assert.doesNotMatch(userMessage, /분량 목표보다 사실에 맞는 서술을 우선/);
    assert.match(userMessage, /<출력 형식>/);
});

test("Upstage route fills the length by default with creative observation guidance", async () => {
    const originalFetch = globalThis.fetch;
    const originalApiKey = process.env.UPSTAGE_API_KEY;
    const requests = [];

    process.env.UPSTAGE_API_KEY = "upstage-test-key";
    globalThis.fetch = async (_url, options) => {
        requests.push(JSON.parse(options.body));
        return Response.json({ choices: [{ message: { content: "자료를 조사하며 결과를 발표함." } }] });
    };

    try {
        const response = await POST(jsonRequest({
            prompt: "과세특 본문을 작성하세요.\n\n<분량 제한>\n전체 byte: 1500byte 이하\n\n<출력 형식>\n오직 본문만 출력",
            additionalInstructions: "개인별 수행 내용을 기준으로 작성",
            targetChars: 589,
            sourceFacts: ["자료를 조사함."],
            model: "solar-pro4",
        }));
        assert.equal(response.status, 200);
    } finally {
        globalThis.fetch = originalFetch;
        restoreEnv("UPSTAGE_API_KEY", originalApiKey);
    }

    assert.equal(requests.length, 1, "체크하지 않으면 사실 대조 호출을 하지 않음");
    const [systemMessage, userMessage] = requests[0].messages.map((message) => message.content);
    assert.match(systemMessage, /창작·보완하여 다양한 관찰 문장으로 전개/);
    assert.match(systemMessage, /아래 사용자 추가 지침은 기본 작성 규칙보다 우선합니다/);
    assert.doesNotMatch(systemMessage, /분량 목표보다 사실에 맞는 서술을 우선/);
    assert.match(userMessage, /본문은 559~571자 정도를 목표/);
    assert.match(userMessage, /핵심 키워드의 의미 범위 안에서/);
    assert.match(userMessage, /활동마다 핵심 수행·성취 한 문장과 서로 다른 관찰/);
    assert.match(userMessage, /관찰 지점이 다른 장면을 골라 씀/);
    assert.match(userMessage, /이미 쓴 내용을 다른 말로 되풀이하지 않음/);
    assert.doesNotMatch(userMessage, /다섯 관점을 각각 별도 문장으로 빠짐없이/);
    assert.doesNotMatch(userMessage, /분량 목표보다 사실에 맞는 서술을 우선/);
});

test("Upstage route retries reasoning-only length responses with the model token budget", async () => {
    const originalFetch = globalThis.fetch;
    const originalApiKey = process.env.UPSTAGE_API_KEY;
    const originalMaxTokens = process.env.UPSTAGE_MAX_TOKENS;
    const calls = [];

    process.env.UPSTAGE_API_KEY = "upstage-test-key";
    delete process.env.UPSTAGE_MAX_TOKENS;

    globalThis.fetch = async (_url, options) => {
        calls.push(JSON.parse(options.body));
        if (calls.length === 1) {
            return Response.json({
                choices: [
                    {
                        message: { content: "", reasoning: "추론 토큰이 길게 생성됨" },
                        finish_reason: "length",
                    },
                ],
            });
        }
        return Response.json({
            choices: [
                {
                    message: { content: "자료 조사 과정에서 핵심 정보를 정리하고 발표함." },
                    finish_reason: "stop",
                },
            ],
        });
    };

    try {
        const response = await POST(jsonRequest({
            prompt: "과세특 본문을 작성하세요.",
            targetChars: 236,
        }));
        const data = await response.json();

        assert.equal(response.status, 200);
        assert.equal(data.result, "자료 조사 과정에서 핵심 정보를 정리하고 발표함.");
    } finally {
        globalThis.fetch = originalFetch;
        restoreEnv("UPSTAGE_API_KEY", originalApiKey);
        restoreEnv("UPSTAGE_MAX_TOKENS", originalMaxTokens);
    }

    assert.equal(calls.length, 2);
    assert.equal(calls[0].max_tokens, 4096);
    assert.equal(calls[1].max_tokens, 4096);
    assert.match(calls[1].messages[1].content, /추론은 최소화하고/);
});

test("Upstage route chooses max tokens and reasoning by model", async () => {
    const originalFetch = globalThis.fetch;
    const originalApiKey = process.env.UPSTAGE_API_KEY;
    const originalModel = process.env.UPSTAGE_MODEL;
    const originalEffort = process.env.UPSTAGE_REASONING_EFFORT;
    const originalMaxTokens = process.env.UPSTAGE_MAX_TOKENS;
    const requests = [];

    process.env.UPSTAGE_API_KEY = "upstage-test-key";
    process.env.UPSTAGE_REASONING_EFFORT = "low";
    delete process.env.UPSTAGE_MAX_TOKENS;

    globalThis.fetch = async (_url, options) => {
        requests.push(JSON.parse(options.body));
        return Response.json({
            choices: [
                {
                    message: { content: "자료 조사 과정에서 핵심 정보를 정리하고 발표함." },
                    finish_reason: "stop",
                },
            ],
        });
    };

    try {
        for (const model of ["solar-mini", "solar-mini-4-5-preview", "solar-pro2", "solar-pro3", "solar-pro4", "syn-pro"]) {
            process.env.UPSTAGE_MODEL = model;
            const response = await POST(jsonRequest({
                prompt: "과세특 본문을 작성하세요.",
                targetChars: 490,
            }));
            assert.equal(response.status, 200);
        }
    } finally {
        globalThis.fetch = originalFetch;
        restoreEnv("UPSTAGE_API_KEY", originalApiKey);
        restoreEnv("UPSTAGE_MODEL", originalModel);
        restoreEnv("UPSTAGE_REASONING_EFFORT", originalEffort);
        restoreEnv("UPSTAGE_MAX_TOKENS", originalMaxTokens);
    }

    assert.deepEqual(
        requests.map((request) => [request.model, request.max_tokens, request.reasoning_effort]),
        [
            ["solar-mini", 16384, undefined],
            ["solar-mini-4-5-preview", 16384, "none"],
            ["solar-pro2", 16384, "low"],
            ["solar-pro3", 65536, "low"],
            ["solar-pro4", 4096, "none"],
            ["syn-pro", 16384, "low"],
        ],
    );
});

test("Upstage route retries one timed-out request", async () => {
    const originalFetch = globalThis.fetch;
    const originalApiKey = process.env.UPSTAGE_API_KEY;
    let calls = 0;

    process.env.UPSTAGE_API_KEY = "upstage-test-key";
    globalThis.fetch = async () => {
        calls += 1;
        if (calls === 1) {
            const error = new Error("aborted");
            error.name = "AbortError";
            throw error;
        }
        return Response.json({
            choices: [{ message: { content: "자료를 정리하고 발표함." } }],
        });
    };

    try {
        const response = await POST(jsonRequest({
            prompt: "과세특 본문을 작성하세요.",
            targetChars: 236,
        }));
        const data = await response.json();

        assert.equal(response.status, 200);
        assert.equal(data.result, "자료를 정리하고 발표함.");
        assert.equal(calls, 2);
    } finally {
        globalThis.fetch = originalFetch;
        restoreEnv("UPSTAGE_API_KEY", originalApiKey);
    }
});
