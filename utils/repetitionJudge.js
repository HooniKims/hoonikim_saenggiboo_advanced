// 같은 내용을 다른 말로 되풀이한 문장을 Solar Mini로 짚어 내는 판정 도우미.
// 서버 라우트(app/api/repetition-check)와 보정 스크립트가 함께 쓴다.

export const REPETITION_JUDGE_MODEL = "solar-mini-4-5-preview";
export const REPETITION_JUDGE_MIN_SENTENCES = 4;

export function splitJudgeSentences(text) {
    return String(text || "")
        .split(/(?<=[.!?])\s+/)
        .map((sentence) => sentence.trim())
        .filter(Boolean);
}

export function buildRepetitionJudgeMessages(sentences) {
    return [
        {
            role: "system",
            content: `학교생활기록부 문단에서 같은 내용을 다른 말로 되풀이한 문장을 찾으세요.
- 뒤 문장을 통째로 지워도 문단 전체의 정보가 거의 줄지 않을 만큼, 앞 문장과 같은 행동·결과·평가를 표현만 바꿔 다시 말한 경우만 반복입니다.
- 활동 이름이나 핵심어가 같다는 이유만으로 반복이 아닙니다. 활동을 소개한 뒤 그 활동의 과정이나 평가를 덧붙이는 문장도 반복이 아닙니다.
- 앞에 없던 새 행동, 방법, 결과, 변화, 평가가 하나라도 있으면 반복이 아닙니다.
- 확실한 경우만 고르고, 애매하면 고르지 마세요.
- JSON만 출력하세요: {"pairs": [[앞 문장 번호, 뒤 문장 번호]]}. 반복이 없으면 {"pairs": []}`,
        },
        {
            role: "user",
            content: sentences.map((sentence, index) => `${index + 1}. ${sentence}`).join("\n"),
        },
    ];
}

export function parseRepetitionPairs(content, sentenceCount) {
    const match = String(content || "").match(/\{[\s\S]*\}/);
    if (!match) return [];
    try {
        const pairs = JSON.parse(match[0])?.pairs;
        if (!Array.isArray(pairs)) return [];
        return pairs
            .map((pair) => (Array.isArray(pair) ? pair.map(Number) : []))
            .filter(([first, second]) => Number.isInteger(first) && Number.isInteger(second)
                && first >= 1 && second >= 1 && first <= sentenceCount && second <= sentenceCount && first !== second)
            .map(([first, second]) => [Math.min(first, second), Math.max(first, second)]);
    } catch {
        return [];
    }
}

export function getLayerKeywords(sourceFacts) {
    return sourceFacts.split(/[\n,，;；]+/)
        .map((entry) => entry.replace(/^\s*활동\d+\s+/, "").replace(/\s*\(성취도 [A-E]\)\s*$/, "").trim())
        .filter(Boolean);
}

export function buildMissingLayerMessages(sentences, keywords) {
    return [
        {
            role: "system",
            content: `학교생활기록부 본문을 읽고 입력 키워드마다 행동(action), 드러난 태도·역량(attitude), 의미·성장 가능성(meaning)의 근거 문장 번호를 각각 고르세요.
- 각 키워드를 별도로 확인하세요. 그 행동이나 느낀 점을 다룬 문장 번호가 action입니다. 해당 행동에서 확인되는 태도 또는 능력의 평가가 attitude입니다.
- meaning은 그 태도·능력이 학습, 학교생활, 관계나 진로에서 어떤 역할을 하는지 또는 어떻게 이어질 수 있는지를 설명하는 부분입니다. ‘돋보임’, ‘뛰어남’, ‘성실함이 드러남’처럼 평가만 하면 meaning은 0입니다.
- 한 문장이 서로 다른 층을 실제로 담고 있으면 그 번호를 중복 사용할 수 있습니다. 다른 활동만 평가한 문장을 현재 키워드의 근거로 삼지 마세요. 본문에 근거가 없는 층은 0입니다.
- 모든 키워드 번호를 한 번씩 포함한 JSON만 출력하세요. 번호는 1부터 시작합니다. 예시 형식 {"coverage":[{"keyword":1,"action":1,"attitude":2,"meaning":0}]}입니다. 본문을 다시 쓰지 마세요.`,
        },
        { role: "user", content: JSON.stringify({
            keywords: keywords.map((text, index) => ({ number: index + 1, text })),
            sentences: sentences.map((text, index) => ({ number: index + 1, text })),
        }) },
    ];
}

export function parseMissingLayers(content, keywords, sentenceCount) {
    const match = String(content || "").match(/\{[\s\S]*\}/);
    if (!match) return null;
    try {
        const { coverage } = JSON.parse(match[0]);
        if (!Array.isArray(coverage) || coverage.length !== keywords.length) return null;
        const seen = new Set();
        const missingLayers = [];
        for (const { keyword, action, attitude, meaning } of coverage) {
            if (!Number.isInteger(keyword) || !keywords[keyword - 1] || seen.has(keyword)
                || ![action, attitude, meaning].every((number) =>
                    Number.isInteger(number) && number >= 0 && number <= sentenceCount)) return null;
            seen.add(keyword);
            if (!action) continue;
            if (!attitude) missingLayers.push({ keyword: keywords[keyword - 1], layer: "attitude" });
            if (!meaning) missingLayers.push({ keyword: keywords[keyword - 1], layer: "meaning" });
        }
        return missingLayers;
    } catch {
        return null;
    }
}

export function describeRepetitionPairs(pairs, sentences) {
    return pairs
        .map(([first, second]) => `${second}번째 문장 '${sentences[second - 1].slice(0, 30)}…'이 ${first}번째 문장과 같은 내용을 되풀이함`)
        .join("; ");
}
