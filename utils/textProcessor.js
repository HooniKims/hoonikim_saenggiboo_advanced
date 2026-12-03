/**
 * AI 생성 텍스트 후처리 유틸리티
 * - 선택한 글자수/byte 제한 절대 초과 불가
 * - 100자 같은 극소 글자수도 완전한 문장으로 마무리
 */

// byte 제한이 실제 기준이며, 글자수는 모델에게 분량을 유도하는 보조 기준입니다.
const MAX_CHARS = 650;
const MAX_BYTES = 1500;

// 마침표를 자동으로 붙이거나 문장 경계를 추정할 때 안전한 동사형 종결만 인정합니다.
// 단음절 어미(음·름·감·다 등)는 다음·흐름·글감·매체마다 같은 일반 명사와 구분할 수 없어
// 멀쩡한 문장 중간이 "다음." 처럼 잘리는 오탐을 만들었기 때문에 제외합니다.
export const RECORD_VERBAL_ENDING_SOURCE = "[가-힣]{2,}(?:함|됨|봄|옴|줌|냄|짐|킴)|(?:했|였|았|었|겠|있|없)음|보임|드러남|나타남|돋보임|지님|뛰어남";
const SAFE_VERBAL_ENDING_PATTERN = new RegExp(`(?:${RECORD_VERBAL_ENDING_SOURCE})$`);
const LAST_VERBAL_ENDING_PATTERN = new RegExp(`.*(?:${RECORD_VERBAL_ENDING_SOURCE})`);
const AVG_KOREAN_BYTES_WITH_SPACES = 2.55;
const PROMPT_KOREAN_BYTES_WITH_SPACES = 2.45;

function clampTargetChars(targetChars) {
    const numeric = Number(targetChars);
    if (!Number.isFinite(numeric)) return MAX_CHARS;
    return Math.min(Math.max(Math.floor(numeric), 1), MAX_CHARS);
}

export function normalizeTargetChars(textLength, manualLength = "") {
    const byteLimit = normalizeTargetBytes(textLength, manualLength);
    return clampTargetChars(Math.ceil(byteLimit / AVG_KOREAN_BYTES_WITH_SPACES));
}

export function normalizeTargetBytes(textLength, manualLength = "") {
    if (textLength === "1500") return 1500;
    if (textLength === "1000") return 1000;
    if (textLength === "600") return 600;
    if (textLength === "manual" && String(manualLength || "").trim() === "") return MAX_BYTES;
    const numeric = Number(textLength === "manual" ? manualLength : textLength);
    if (!Number.isFinite(numeric)) return MAX_BYTES;
    return Math.min(Math.max(Math.floor(numeric), 1), MAX_BYTES);
}

export function getUtf8ByteLength(text) {
    const value = String(text || "");
    if (typeof TextEncoder !== "undefined") {
        return new TextEncoder().encode(value).length;
    }

    return Array.from(value).reduce((total, char) => {
        const codePoint = char.codePointAt(0);
        if (codePoint <= 0x7f) return total + 1;
        if (codePoint <= 0x7ff) return total + 2;
        if (codePoint <= 0xffff) return total + 3;
        return total + 4;
    }, 0);
}

/**
 * 글자수에 따른 동적 버퍼 비율 계산
 * 짧은 글자수일수록 더 많은 여유 공간 확보
 */
function getBufferRatio(targetChars) {
    return 0.85;
}

/**
 * AI에게 보낼 프롬프트용 글자수 계산
 * @param {number} userRequestedChars - 사용자가 요청한 글자수
 * @returns {number} AI에게 요청할 글자수
 */
export function getPromptCharLimit(userRequestedChars) {
    const targetChars = clampTargetChars(userRequestedChars);
    const bufferRatio = getBufferRatio(targetChars);
    return Math.floor(targetChars * bufferRatio);
}

export function getByteTargetVisibleRange(targetChars, minTargetBytes = 0) {
    const maxAllowed = clampTargetChars(targetChars);
    const byteBasedMinimum = Number(minTargetBytes) > 0
        ? Math.ceil(Number(minTargetBytes) / PROMPT_KOREAN_BYTES_WITH_SPACES)
        : getPromptCharLimit(maxAllowed);
    const min = Math.min(maxAllowed, byteBasedMinimum);
    const max = maxAllowed;
    return { min, max };
}

export function getMinimumTargetChars(userRequestedChars) {
    const targetChars = clampTargetChars(userRequestedChars);
    return Math.floor(targetChars * 0.85);
}

export function getMinimumTargetBytes(byteLimit) {
    const numeric = Number(byteLimit);
    const normalizedBytes = Number.isFinite(numeric)
        ? Math.min(Math.max(Math.floor(numeric), 1), MAX_BYTES)
        : MAX_BYTES;
    return Math.floor(normalizedBytes * 0.85);
}

export function getMaxTokensForTargetChars(targetChars) {
    const cappedChars = clampTargetChars(targetChars);
    // 토큰 한도는 글자수 제한보다 넉넉하게 잡고, 최종 글자수는 후처리/검증에서 강제한다.
    return Math.max(512, Math.min(2048, Math.ceil(cappedChars * 3.4)));
}

// 기본(분량 채우기): 입력 키워드와 성취 수준 범위에서 수행 과정·태도 등을 창작·보완해 분량을 채운다.
const FILL_EXPANSION_GUIDELINE = `개인별 활동 내용이 있으면 그 수행·역할·관찰 단서를 우선 활용하고, 입력된 활동의 동기와 핵심어 및 성취 수준의 범위에서 수행 과정, 사고 수준, 참여 태도, 피드백 반영, 관찰 가능한 결과, 성장 단서를 자연스럽게 창작·보완하되, 입력에 없는 새 활동·작품명·수상·기관·점수·수치·실험 결과 같은 검증 불가능한 새 사실은 지어내지 않음. 각 문장에는 앞 문장에 없던 새 내용을 담고, 이미 쓴 내용을 다른 말로 되풀이하지 않음`;
// 학생 기록(과세특·동아리·행발)에서만 쓰는 키워드 풀어쓰기 지침. 가정통신문 키워드는 조언 영역이라 쓰지 않는다.
const FILL_KEYWORD_GUIDELINE = `입력이 짧은 키워드로만 되어 있으면 각 키워드를 학생이 실제로 한 활동이나 느낀 점으로 보고 완전한 문장으로 풀어 씀. 느낀 점 키워드(재미, 뿌듯함, 어려움 등)는 학생의 흥미, 태도, 깨달음으로 서술함`;
const STRICT_FACTS_EXPANSION_GUIDELINE = `개인별 활동의 수행·역할·관찰 단서를 우선 활용함. 입력이 짧은 키워드로만 되어 있으면 각 키워드를 학생이 실제로 한 활동이나 느낀 점으로 보고, 행동과 역량·태도, 의미·성장을 문장에 자연스럽게 엮음.
- 키워드가 직접 가리키는 행동과 생각을 풀어 쓰고 입력에 적힌 시기·변화도 빠짐없이 반영함. 느낀 점 키워드(재미, 뿌듯함, 어려움 등)는 학생의 흥미, 태도, 깨달음으로 서술함.
- 행동과 태도를 한 문장에 묶거나, 활동의 주제나 맥락이 살아 있는 평가를 다음 문장에 배치하는 등 문장 짜임을 바꿔 씀. ‘돋보임’, ‘뛰어남’ 같은 평가는 구체적인 활동이나 능력에 붙이고 평가만 한 문장으로 떼지 않음. 성취 수준은 평가의 강도에 반영함.
- 행동이 보여 주는 강점이 학습·학교생활·진로에서 어떤 의미를 갖는지 구체적으로 설명함. ‘습관이 자리 잡음’, ‘안목으로 확장됨’, ‘책임감이 단단해짐’ 같은 변화는 기록에 없으면 앞으로의 가능성이나 기대형으로만 씀.
- ‘이 모습에서’, ‘바탕이 됨’, ‘기대됨’, ‘드러남’은 한 문단에 각각 최대 두 번만 씀. 키워드마다 한 일, 그 행동에서 드러난 태도, 의미나 성장 가능성까지만 다룸. 키워드가 적으면 세 층을 다 쓴 뒤 목표보다 짧아도 됨. 새 행동이나 같은 말로 분량을 채우지 않음.
- 키워드에 없는 새 활동, 도구, 결과, 수치는 덧붙이지 않음. 선별, 배열, 분류, 기준 세우기, 자료 구성, 준비, 점검, 계획 세우기 같은 방법·절차·준비 과정·산출물도 입력에 있을 때만 씀. 새로운 협력 장면, 기간, 반복 횟수도 지어내지 않음.
예시 ‘영수증 날짜별 정리’ → 영수증을 날짜별로 꼼꼼히 정리하며 맡은 일을 빈틈없이 처리하는 성실함을 보임. 기록을 중시하는 태도가 학급에서 맡은 역할에 대한 신뢰로 이어질 수 있음.`;

export function getExpansionFrameworkGuideline(strictFacts = false, mode = "record") {
    if (mode === "letter") return FILL_EXPANSION_GUIDELINE;
    return strictFacts ? STRICT_FACTS_EXPANSION_GUIDELINE : `${FILL_EXPANSION_GUIDELINE}. ${FILL_KEYWORD_GUIDELINE}`;
}

/**
 * 글자수별 프롬프트 지침 생성
 * @param {number} targetChars - 목표 글자수
 * @returns {string} 프롬프트에 추가할 글자수 지침
 */
export function getCharacterGuideline(targetChars, targetBytes = 0, minTargetBytes = 0, { strictFacts = false, mode = "record" } = {}) {
    const promptLimit = getPromptCharLimit(targetChars);
    const maxAllowed = clampTargetChars(targetChars);
    const maxAllowedBytes = Number(targetBytes) > 0 ? Math.min(Math.floor(Number(targetBytes)), MAX_BYTES) : 0;
    const minAllowedBytes = Number(minTargetBytes) > 0 ? Math.floor(Number(minTargetBytes)) : 0;
    const visibleRange = getByteTargetVisibleRange(maxAllowed, minAllowedBytes);
    const expansionFramework = getExpansionFrameworkGuideline(strictFacts, mode);

    if (maxAllowedBytes > 0) {
        return `
<분량 제한>
전체 byte: ${maxAllowedBytes}byte 이하 (초과 불가)
목표 byte: ${minAllowedBytes || Math.floor(maxAllowedBytes * 0.85)}byte ~ ${maxAllowedBytes}byte
Target visible length: write ${visibleRange.min}-${visibleRange.max} Korean visible characters for the ${maxAllowedBytes}byte setting.
작성 분량 참고: 한글 기준 약 ${promptLimit}자 안팎, 공백과 문장부호에 따라 달라질 수 있음

작성 방법:
1. ${strictFacts ? "키워드별 세 층을 다 쓴 뒤에는 목표보다 짧아도 됨. 새 행동이나 같은 말로 분량을 채우지 않음" : "최종 출력은 선택한 byte 제한의 85% 이상을 목표로 충분히 구체적으로 작성"}
2. ${strictFacts ? "키워드별로 행동, 역량·태도, 의미·성장을 구체적으로 서술" : "분량이 부족하지 않도록 활동의 과정, 근거, 태도, 변화, 구체적 수행 장면을 촘촘하게 서술"}
3. 초과가 우려되면 마지막 문장 하나를 줄이되, 문장이 중간에 끊기지 않도록 작성
4. 모든 문장은 완전한 종결어미와 마침표로 끝냄
5. 줄바꿈 없이 하나의 문단으로 작성
6. 문장이 끝나면 마침표(.)를 찍고 한 칸 띄우며, 마지막 문장은 마침표(.)로 끝내고 바로 종료함

${expansionFramework}
`;
    }

    if (targetChars <= 100) {
        return `
<글자수 제한>
전체 글자수: ${maxAllowed}자 이하 (공백 포함, 초과 불가)
목표: ${promptLimit}자 내외

작성 방법:
1. 2~3개의 온전한 문장으로 작성
2. 각 문장에 구체적인 활동 내용을 포함 (예: "~활동에서 ~하여 ~함.")
3. "깊이 있게 읽음." 같은 내용 없는 짧은 문장은 사용하지 않음
4. 모든 문장은 '~함.', '~음.', '~임.' 등 완전한 종결어미로 끝냄
5. 최종 출력은 ${maxAllowed}자 이하, 완전한 문장으로 끝냄
6. 문장이 끝나면 마침표(.)를 찍고 한 칸 띄우며, 마지막 문장은 마침표(.)로 끝내고 바로 종료함

${expansionFramework}
`;
    } else if (targetChars <= 200) {
        return `
<글자수 제한>
전체 글자수: ${maxAllowed}자 이하 (공백 포함, 초과 불가)
목표: ${promptLimit}자 ~ ${maxAllowed}자

작성 방법:
1. 3~4개의 온전한 문장으로 작성
2. 각 문장에 구체적인 활동, 과정, 결과를 포함하여 의미 있게 서술
3. "깊이 있게 읽음.", "논리적으로 글을 씀." 같은 내용 없는 짧은 문장은 사용하지 않음
4. 문장 예시: "환경 문제에 대한 조사 활동에서 미세먼지의 원인과 대책을 분석하고 발표 자료를 체계적으로 구성함."
5. 모든 문장은 완전한 종결어미(~함, ~음, ~임)와 마침표로 끝냄
6. 최종 출력은 ${maxAllowed}자 이하, 완전한 문장으로 끝냄
7. 문장이 끝나면 마침표(.)를 찍고 한 칸 띄우며, 마지막 문장은 마침표(.)로 끝내고 바로 종료함

${expansionFramework}
`;
    } else {
        return `
<글자수 제한>
전체 글자수: ${maxAllowed}자 이하 (공백 포함, 초과 불가)
목표: ${promptLimit}자 ~ ${maxAllowed}자

작성 방법:
1. ${maxAllowed}자 제한을 인지하고 계획적으로 작성
2. 초과하면 문장을 줄여서 다시 작성
3. 각 문장에 구체적인 활동, 과정, 결과를 포함하여 의미 있게 서술
4. 모든 문장은 완전한 종결어미로 끝냄. 마지막 문장이 중간에 끊기지 않도록 함
5. 최종 출력은 ${maxAllowed}자 이하, 완전한 문장으로 끝냄
6. 문장이 끝나면 마침표(.)를 찍고 한 칸 띄우며, 마지막 문장은 마침표(.)로 끝내고 바로 종료함

${expansionFramework}
`;
    }
}

/**
 * AI 출력에서 메타 정보(글자수, 분석 내용 등) 제거
 * @param {string} text - AI 생성 텍스트
 * @returns {string} 정제된 텍스트
 */
export function cleanMetaInfo(text) {
    if (!text) return text;

    // 모델이 지침 충돌을 설명하며 덧붙이는 후행 주석은 본문이 아님.
    let cleaned = text.replace(/\s*\(?\s*※[\s\S]*$/g, "");

    // 모델이 본문 뒤에 붙인 분량·형식 준수 설명은 첫 메타 문장부터 제거한다.
    cleaned = cleaned.replace(
        /\s+(?:(?:[가-힣A-Za-z0-9]+\s*)?과목\s*세부능력\s*및\s*특기사항으로\s*기록된\s*내용|전체\s*서술(?:은|을)|최종\s*출력(?:은|을)|총\s*(?:byte|바이트)\s*수|활동별\s*과정과\s*결과|마지막\s*문장(?:은|을)|출력\s*금지\s*(?:기호|용어)|모든\s*내용은\s*입력)[\s\S]*$/i,
        "",
    );
    cleaned = cleaned.replace(
        /\s+\[(?:시스템\s*오류|재작성\s*요청|최종\s*출력|검증(?:\s*결과)?)\][\s\S]*$/i,
        "",
    );

    // 괄호 안의 메타 정보 제거: (자세한 내용 포함, 330자), (약 490자), (글자수: 330) 등
    cleaned = cleaned.replace(/\s*\([^)]*\d+자[^)]*\)/g, '');
    cleaned = cleaned.replace(/\s*\([^)]*글자[^)]*\)/g, '');
    cleaned = cleaned.replace(/\s*\([^)]*자세한[^)]*\)/g, '');
    cleaned = cleaned.replace(/\s*\([^)]*내용\s*포함[^)]*\)/g, '');

    // 끝부분의 메타 정보 제거: "--- 330자" 또는 "[330자]" 등
    cleaned = cleaned.replace(/\s*[-─]+\s*\d+자\s*$/g, '');
    cleaned = cleaned.replace(/\s*\[\d+자\]\s*$/g, '');
    cleaned = cleaned.replace(/\s*\d+자\s*$/g, '');

    // 분석/검증 관련 문구 제거
    cleaned = cleaned.replace(/\s*\[분석[^\]]*\]/g, '');
    cleaned = cleaned.replace(/\s*\[검증[^\]]*\]/g, '');
    cleaned = cleaned.replace(/\s*\(?\s*\d+\s*(?:byte|바이트)\s*\)?\.?\s*$/gi, '');
    cleaned = cleaned.replace(/\s*\(?\s*(?:byte|바이트)\s*[:：]\s*\d+\s*\)?\.?\s*$/gi, '');
    cleaned = cleaned.replace(/\s*\(\s*(?:byte|바이트)\s*[:：][^)]*\)\s*$/gi, '');

    return cleaned.trim();
}

/**
 * 문장이 완전한 한국어 종결어미로 끝나는지 확인
 * @param {string} text - 텍스트
 * @returns {boolean}
 */
function isCompleteSentence(text) {
    if (!text) return false;
    const trimmed = text.trim();
    // 한국어 종결 패턴: ~함, ~음, ~임, ~됨, ~봄, ~옴, ~다, ~요 + 마침표/느낌표/물음표
    return /(?:함|음|임|됨|봄|옴|줌|춤|움|늠|름|남|냄|김|짐|님|감|다|요|까|니|보임|드러남|나타남|돋보임|지님|뛰어남)[.!?]\s*$/.test(trimmed);
}

/**
 * 텍스트를 문장 단위로 분리
 * @param {string} text - 텍스트
 * @returns {string[]} 문장 배열
 */
function splitIntoSentences(text) {
    if (!text) return [];
    // 마침표, 느낌표, 물음표 뒤에서 분리 (단, 뒤에 공백이나 문자열 끝이 있을 때)
    return text.split(/(?<=[.!?])\s+/).filter(s => s.trim());
}

/**
 * 글자수 초과시 마지막 완전한 문장까지만 잘라내는 후처리 함수
 * @param {string} text - AI 생성 텍스트
 * @param {number} targetChars - 목표 글자수
 * @returns {string} 처리된 텍스트
 */
export function truncateToCompleteSentence(text, targetChars) {
    // 먼저 메타 정보 제거
    let cleaned = cleanMetaInfo(text);

    if (!cleaned) return '';

    // 절대 상한선 적용
    const maxAllowed = clampTargetChars(targetChars);

    // 이미 제한 내이고 완전한 문장으로 끝나면 그대로 반환
    if (cleaned.length <= maxAllowed && isCompleteSentence(cleaned)) {
        return cleaned.trim();
    }

    // 문장 단위로 분리
    const sentences = splitIntoSentences(cleaned);

    if (sentences.length === 0) {
        return cleaned.length <= maxAllowed ? cleaned.trim() : '';
    }

    let result = '';

    for (const sentence of sentences) {
        const trimmedSentence = sentence.trim();
        const endsWithPunctuation = /[.!?]$/.test(trimmedSentence);

        // 마침표 없는 끝조각은 안전한 동사형 종결일 때만 문장으로 인정
        // (중간에 끊긴 "…하며 다음" 같은 조각에 마침표를 붙이면 잘못된 문장이 됨)
        // 단, 완결 문장이 하나도 없으면 조각이라도 보존해 경고와 함께 수용되게 함
        if (!endsWithPunctuation && !SAFE_VERBAL_ENDING_PATTERN.test(trimmedSentence) && result) {
            break;
        }

        const completeSentence = endsWithPunctuation
            ? trimmedSentence
            : trimmedSentence + '.';

        const candidate = result + (result ? ' ' : '') + completeSentence;

        if (candidate.length <= maxAllowed) {
            result = candidate;
        } else {
            // 더 추가하면 초과 → 여기서 중단
            break;
        }
    }

    // 결과가 너무 짧으면 (목표의 50% 미만) 첫 문장이라도 확보
    const minAcceptable = maxAllowed * 0.5;
    if (result.length < minAcceptable && sentences.length > 0) {
        const firstSentence = sentences[0].trim();
        const endsWithPunctuation = /[.!?]$/.test(firstSentence);

        if (endsWithPunctuation || SAFE_VERBAL_ENDING_PATTERN.test(firstSentence)) {
            const completeFirst = endsWithPunctuation ? firstSentence : firstSentence + '.';

            if (completeFirst.length <= maxAllowed) {
                result = completeFirst;
            }
        }
    }

    // 결과가 여전히 비어있으면 강제로 마지막 마침표까지만 자르기
    if (!result && cleaned.length > 0) {
        let truncated = cleaned.substring(0, maxAllowed);

        // 마지막 완전한 문장(마침표)까지 찾기
        const lastPeriodIndex = truncated.lastIndexOf('.');

        if (lastPeriodIndex > truncated.length * 0.5) {
            result = truncated.substring(0, lastPeriodIndex + 1);
        } else {
            // 마침표가 너무 앞에 있으면 안전한 동사형 종결어미 패턴으로 자르기
            const match = truncated.match(LAST_VERBAL_ENDING_PATTERN);
            if (match) {
                result = match[0] + '.';
            } else {
                // 최후의 수단: 그냥 자르고 마침표 추가
                const lastSpaceIndex = truncated.lastIndexOf(' ');
                if (lastSpaceIndex > truncated.length * 0.7) {
                    result = truncated.substring(0, lastSpaceIndex).replace(/[,\s]+$/, '') + '.';
                } else {
                    result = truncated.replace(/[,\s]+$/, '') + '.';
                }
            }
        }
    }

    return result.trim();
}

/**
 * 레거시 호환용: 기존 truncateToCharLimit 함수와 동일한 인터페이스 제공
 * @param {string} text - AI 생성 텍스트
 * @param {number} maxChars - 최대 글자수
 * @returns {string} 처리된 텍스트
 */
export function truncateToCharLimit(text, maxChars) {
    return truncateToCompleteSentence(text, maxChars);
}
