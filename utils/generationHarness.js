import {
    cleanMetaInfo,
    getByteTargetVisibleRange,
    getExpansionFrameworkGuideline,
    getMinimumTargetChars,
    getUtf8ByteLength,
    RECORD_VERBAL_ENDING_SOURCE,
    truncateToCompleteSentence,
} from "./textProcessor.js";

const RECORD_ENDINGS = "함|음|임|됨|봄|옴|줌|춤|움|늠|름|남|냄|김|킴|짐|님|감|침|보임|드러남|나타남|돋보임|지님|뛰어남";
// 문장 중간 마침표 삽입 경계: 단음절 어미 전체를 허용하면 다음·매체마다·글감·흐름 같은
// 일반 명사 뒤에 마침표가 찍혀 문장이 훼손되므로, 안전한 동사형 종결과
// ㄴ받침 평서형(~한다·높인다)만 경계로 인정함 (보다·마다·바다 제외)
// ㄴ받침 글자(한·인·는 등)만 모은 문자 집합. '데려다 주며'·'가져다 놓음'의 '다'는 경계가 아님
const NIEUN_FINAL_SYLLABLES = Array.from({ length: 399 }, (_, index) => String.fromCharCode(0xac00 + index * 28 + 4)).join("");
const RECORD_SENTENCE_BOUNDARY_ENDINGS = `${RECORD_VERBAL_ENDING_SOURCE}|(?<=[${NIEUN_FINAL_SYLLABLES}])다`;
const RECORD_CLOSABLE_ENDING_PATTERN = new RegExp(`(?:${RECORD_SENTENCE_BOUNDARY_ENDINGS})$`);
const LETTER_ENDINGS = "습니다|합니다|입니다|됩니다|바랍니다|드립니다|좋겠습니다|필요합니다|응원합니다";
const LETTER_CLOSABLE_ENDING_PATTERN = new RegExp(`(?:${LETTER_ENDINGS})$`);
const RECORD_ENDING_PATTERN = new RegExp(`(?:${RECORD_ENDINGS})\\.\\s*$`);
const LETTER_ENDING_PATTERN = new RegExp(`(?:${LETTER_ENDINGS})\\.\\s*$`);

const RECORD_SUBJECT_PATTERN = /(?:^|\s)(학생은|이 학생은|해당 학생은|학생이|OO는|OO가)\s*/;
const LETTER_SUBJECT_PATTERN = /(?:^|\s)(학생은|학생이|OO가|OO는|자녀분이|자녀가)\s*/;

const PAST_TENSE_PATTERN = /(?:했|하였|였|되었|보였|시켰)(?:음|으며|으나|지만|고|던|다고|다는|기에|어|습니다|다)/;
const SUMMARY_CLOSING_PATTERN = /(^|[.!?]\s*)(이러한|이를 통해|이와 같이|앞으로|향후|결과적으로|종합적으로|요약하면|결론적으로|모든 활동에서|각 활동에서|모든 상황에서)\s*/;
const COMMON_CLOSING_TRANSITION_PATTERN = /(^|[.!?]\s*)(마지막으로|끝으로|마무리하며|덧붙여|추가로)\s*/;
// 등급 설명·작성 지시문이 본문에 그대로 옮겨진 흔적 (예: "잘 해냄 기조를 유지하며", "협력 태도가 드러나게 하며")
const PROMPT_LEAK_PATTERN = /(?:기조를\s*유지|드러나게\s*(?:하며|하고|서술|씀|작성)|(?:참여\s*과정|자료\s*정리|협력\s*태도)·(?:참여\s*과정|자료\s*정리|협력\s*태도))/;
const META_TEXT_PATTERN = /(글자수\s*[:：]?|\d+\s*(?:[bB][yY][tT][eE]|바이트)|분량\s*초과|마지막\s*문장\s*줄임|검증\s*포인트|Why-How-What-Learn|구조를\s*적용해\s*확장|(^|[\r\n])\s*분석\s*[:：]|다음은|작성한\s*내용|본문은|키워드가\s*입력되지|입력해\s*주시면|알려주시면|완성해\s*드리겠습니다|작성해\s*드리겠습니다|즉시\s*작성|※\s*주의|시스템\s*오류|재작성\s*요청|사용자\s*추가\s*지침|지침\s*충돌)/;
const LIST_OR_TITLE_PATTERN = /(^|\n)\s*(?:[-*]|[0-9]+[.)])\s+/;
const RECORD_GRADE_LABEL_PATTERN = /(?:활동\s*\d+\s*)?[\[(]\s*[A-E]\s*[\])]|(?:^|[\s"'“”‘’])(?:[A-E]\s*(?:등급|급)|등급\s*[A-E])(?=$|[\s,.!?)]|[가-힣])/;
const RECORD_GRADE_LABEL_GLOBAL_PATTERN = /(?:활동\s*\d+\s*)?[\[(]\s*[A-E]\s*[\])]|(?:^|[\s"'“”‘’])(?:[A-E]\s*(?:등급|급)|등급\s*[A-E])(?=$|[\s,.!?)]|[가-힣])/g;
const LETTER_DIRECT_ADVICE_PATTERN = /(?:해\s*보세요|보세요|하세요|하십시오)/;
const SENTENCE_SPACING_PATTERN = /[!?]|\s+\.|\. {2,}|(?<!\.)\.(?=\S)/;
const RECORD_MISSING_PERIOD_PATTERN = new RegExp(`(?:${RECORD_SENTENCE_BOUNDARY_ENDINGS})(?![.!?])\\s+(?=[가-힣A-Za-z0-9"'“”‘’(])`);
const LETTER_MISSING_PERIOD_PATTERN = new RegExp(`(?:${LETTER_ENDINGS})(?![.!?])\\s+(?=[가-힣A-Za-z0-9"'“”‘’(])`);
const RECORD_MISSING_PERIOD_GLOBAL_PATTERN = new RegExp(`(${RECORD_SENTENCE_BOUNDARY_ENDINGS})(?![.!?])\\s+(?=[가-힣A-Za-z0-9"'“”‘’(])`, "g");
const LETTER_MISSING_PERIOD_GLOBAL_PATTERN = new RegExp(`(${LETTER_ENDINGS})(?![.!?])\\s+(?=[가-힣A-Za-z0-9"'“”‘’(])`, "g");
const MAX_CHARS = 650;
const INITIALISM_PERIOD_MARKER = "\uE000";
const LENGTH_SHORTFALL_ISSUE_CODES = new Set(["under_min_chars", "under_min_bytes"]);
const NON_BLOCKING_GENERATION_ISSUE_CODES = new Set([...LENGTH_SHORTFALL_ISSUE_CODES, "repeated_stock_phrase"]);
const NON_BLOCKING_LETTER_ISSUE_CODES = new Set(["under_min_chars", "under_min_bytes"]);
const STRICT_STOCK_PHRASES = ["이 모습에서", "바탕이 됨", "기대됨", "드러남"];
const LETTER_ADVICE_DOMAIN_PATTERNS = [
    { name: "학업", pattern: /(학업|학습|배움|공부|계획)/ },
    { name: "건강", pattern: /(건강|생활\s*리듬|휴식|몸과\s*마음|신체\s*리듬)/ },
    { name: "친구관계", pattern: /(친구|또래|관계|배려|존중|경청|협력)/ },
    { name: "가족관계", pattern: /(가족|가정|대화|지지|격려|관심)/ },
];

// 활동 구간별 톤 검증에서 "다른 등급 수준"으로 판정하는 표현 클래스.
// 필수(요구) 표현은 페이지가 activityToneRules.evidence로 넘기고(단일 출처 유지),
// 여기서는 등급 간 침범(C 구간에 E급 표현, E 구간에 칭찬 등)만 정규식으로 검사함
const GRADE_TONE_MARKER_CLASSES = {
    praise: { label: "최상위 칭찬", pattern: /주도적|돋보이|돋보임|탁월|뛰어난|뛰어남/ },
    c: { label: "C 수준 보완", pattern: /단계적인 보완|단계적으로 보완|보완할 필요|보완이 필요|연습이 요구|연습이 필요|연습이 더해지면|익혀 가는 과정|높일 여지|향상이 기대|도달하지 못|이해의 제한/ },
    d: { label: "D 수준 보완", pattern: /반복적인 안내|지속적인 교사 지원|다시 확인할 필요|적용에 어려움|(?<!매우\s)많은 보완/ },
    e: { label: "E 수준 보완", pattern: /기본 요건을 충족|매우 많은 보완|지속적인 개별 지도|기초 학습 지원|절차부터 다시/ },
    // C는 "참여했고 다듬는 중" 프레임을 유지해야 하므로 직접적인 결핍 서술을 금지함
    hard: { label: "직접 결핍 서술", pattern: /도달하지 못|이해의 제한|미흡|부족/ },
};
// 등급별로 해당 활동 구간에 섞이면 안 되는 표현 클래스
const GRADE_TONE_FORBIDDEN_CLASSES = {
    A: ["c", "d", "e"],
    B: ["c", "d", "e"],
    C: ["d", "e", "praise", "hard"],
    D: ["e", "praise"],
    E: ["praise"],
};
// 해당 등급 구간에 반드시 있어야 하는 증거 표현(evidence)을 검사할 등급
const GRADE_TONE_EVIDENCE_REQUIRED = new Set(["C", "D", "E"]);

const ISSUE_LABELS = {
    empty: "응답이 비어 있음",
    over_target_chars: "글자수 제한 초과",
    line_break: "줄바꿈 포함",
    forbidden_subject: "금지 주어 포함",
    forbidden_term: "출력 금지 용어 포함",
    under_min_chars: "목표 글자수 미달",
    under_min_bytes: "목표 byte 미달",
    over_target_bytes: "byte 제한 초과",
    past_tense: "과거형 표현 포함",
    summary_closing: "요약/마무리 표현 포함",
    meta_text: "메타 설명 포함",
    prompt_leak: "작성 지시문이 본문에 섞임",
    list_or_title: "목록/제목 형식 포함",
    incomplete_sentence: "문장 종결 불완전",
    repeated_sentence: "같은 문장 반복",
    repeated_stock_phrase: "같은 상투 구절 반복",
    fact_review_unavailable: "사실 대조 결과 없음",
    sentence_spacing: "문장 마침표/띄어쓰기 오류",
    grade_label: "등급 기호 출력",
    grade_tone_mismatch: "활동별 성취 수준 표현 불일치",
    direct_advice: "직접 지시형 표현 포함",
    missing_required_term: "필수 설정 용어 누락",
    missing_required_content: "필수 활동 또는 성취 표현 누락",
    activity_order: "공통 활동 순서 불일치",
    banned_term: "설정과 충돌하는 용어 포함",
    missing_advice_domain: "방학 조언 영역 부족",
};

function clampTargetChars(targetChars) {
    const numeric = Number(targetChars);
    if (!Number.isFinite(numeric)) return MAX_CHARS;
    return Math.min(Math.max(Math.floor(numeric), 1), MAX_CHARS);
}

function escapeRegExp(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalizeSpaces(text) {
    return String(text || "")
        .replace(/\s*\r?\n+\s*/g, " ")
        .replace(/[ \t]+/g, " ")
        .trim();
}

function protectInitialismPeriods(text) {
    return String(text || "").replace(
        /\b[A-Za-z](?:\.[A-Za-z])+(?:\.)?/g,
        (initialism) => initialism.replace(/\./g, INITIALISM_PERIOD_MARKER),
    );
}

function getMissingPeriodPattern(mode) {
    return mode === "letter" ? LETTER_MISSING_PERIOD_PATTERN : RECORD_MISSING_PERIOD_PATTERN;
}

function getMissingPeriodGlobalPattern(mode) {
    return mode === "letter" ? LETTER_MISSING_PERIOD_GLOBAL_PATTERN : RECORD_MISSING_PERIOD_GLOBAL_PATTERN;
}

function hasSentenceSpacingIssue(text, mode) {
    const source = protectInitialismPeriods(String(text || "").trim());
    return SENTENCE_SPACING_PATTERN.test(source) || getMissingPeriodPattern(mode).test(source);
}

function formatSentenceSpacing(text, mode = "record") {
    let result = protectInitialismPeriods(normalizeSpaces(text))
        .replace(/[!?]/g, ".")
        .replace(getMissingPeriodGlobalPattern(mode), "$1. ")
        .replace(/\s+\./g, ".")
        .replace(/\.{2,}/g, ".")
        .replace(/\.\s*/g, ". ")
        .replaceAll(INITIALISM_PERIOD_MARKER, ".")
        .trim();

    if (result && !result.endsWith(".")) {
        // 중간에 끊긴 조각("…하며 다음")에 마침표를 붙이면 잘못된 문장이 되므로,
        // 완결된 종결어미로 끝날 때만 마침표를 보충함 (미완결 조각은 이후
        // truncateToCompleteSentence가 잘라내거나 incomplete_sentence 검증이 걸러냄)
        const closablePattern = mode === "letter" ? LETTER_CLOSABLE_ENDING_PATTERN : RECORD_CLOSABLE_ENDING_PATTERN;
        if (closablePattern.test(result)) {
            result += ".";
        }
    }

    return result;
}

// 같은 글 안의 되풀이: 어절 5개가 그대로 이어지는 구절이 다른 문장에 다시 나오거나,
// 두 문장의 글자 짝(bigram)이 65% 이상 겹치면 반복으로 본다.
// (오늘 테스트에서 '반복이 심하다'고 본 결과는 걸리고, 정상 결과는 대부분 통과하는 기준)
const REPEATED_EOJEOL_COUNT = 5;
const SIMILAR_SENTENCE_RATIO = 0.65;
const SIMILAR_SENTENCE_MIN_CHARS = 20;
const REPEATED_SENTENCE_REMOVAL_RATIO = 0.8;

function getCharacterBigrams(sentence) {
    const compact = sentence.replace(/[\s.,!?]/g, "");
    return Array.from({ length: Math.max(0, compact.length - 1) }, (_, index) => compact.slice(index, index + 2));
}

function getBigramSimilarity(left, right) {
    const leftBigrams = getCharacterBigrams(left);
    const rightBigrams = getCharacterBigrams(right);
    const counts = new Map();
    leftBigrams.forEach((bigram) => counts.set(bigram, (counts.get(bigram) || 0) + 1));
    let shared = 0;
    rightBigrams.forEach((bigram) => {
        if ((counts.get(bigram) || 0) > 0) {
            shared += 1;
            counts.set(bigram, counts.get(bigram) - 1);
        }
    });
    return (2 * shared) / ((leftBigrams.length + rightBigrams.length) || 1);
}

export function findRepeatedContent(text) {
    const sentences = String(text || "").split(/(?<=[.!?])\s+/).map((sentence) => sentence.trim()).filter(Boolean);
    const firstSentenceByPhrase = new Map();
    for (let index = 0; index < sentences.length; index += 1) {
        const words = sentences[index].replace(/[.,!?]/g, "").split(/\s+/).filter(Boolean);
        for (let start = 0; start + REPEATED_EOJEOL_COUNT <= words.length; start += 1) {
            const phrase = words.slice(start, start + REPEATED_EOJEOL_COUNT).join(" ");
            if (!firstSentenceByPhrase.has(phrase)) {
                firstSentenceByPhrase.set(phrase, index);
            } else if (firstSentenceByPhrase.get(phrase) !== index) {
                return `'${phrase}' 구절 반복`;
            }
        }
    }
    const longSentences = sentences.filter((sentence) => sentence.replace(/\s/g, "").length >= SIMILAR_SENTENCE_MIN_CHARS);
    for (let i = 0; i < longSentences.length; i += 1) {
        for (let j = i + 1; j < longSentences.length; j += 1) {
            if (getBigramSimilarity(longSentences[i], longSentences[j]) >= SIMILAR_SENTENCE_RATIO) {
                return `'${longSentences[j].slice(0, 30)}…' 문장이 앞 문장과 거의 같음`;
            }
        }
    }
    return "";
}

async function removeRepeatedSentences(text, checkRepetition) {
    const sentences = splitCompleteSentences(text);
    if (sentences.length < 2) return text;

    const repeatedIndexes = new Set();
    for (let index = 1; index < sentences.length; index += 1) {
        for (let earlier = 0; earlier < index; earlier += 1) {
            if (!repeatedIndexes.has(earlier)
                && getBigramSimilarity(sentences[earlier], sentences[index]) >= REPEATED_SENTENCE_REMOVAL_RATIO) {
                repeatedIndexes.add(index);
                break;
            }
        }
    }

    if (typeof checkRepetition === "function") {
        try {
            // 원래 문장 순서를 넘겨 판정의 문장 번호와 삭제할 위치를 일치시킨다.
            const { pairs } = await checkRepetition(text) || {};
            for (const pair of Array.isArray(pairs) ? pairs : []) {
                if (!Array.isArray(pair)) continue;
                const [first, second] = pair.map(Number);
                if (Number.isInteger(first) && Number.isInteger(second)
                    && first >= 1 && first < second && second <= sentences.length) {
                    repeatedIndexes.add(second - 1);
                }
            }
        } catch {
            // 외부 판정을 받지 못하면 문장 유사도로 확인한 결과만 적용한다.
        }
    }

    if (!repeatedIndexes.size || repeatedIndexes.size >= sentences.length) return text;
    console.info(`[반복 정리] 같은 내용을 되풀이한 문장 ${repeatedIndexes.size}개를 지움`);
    return sentences.filter((_, index) => !repeatedIndexes.has(index)).join(" ");
}

function addIssue(issues, code, detail = "") {
    issues.push({
        code,
        message: ISSUE_LABELS[code] || code,
        detail,
    });
}

function hasCompleteEnding(text, mode) {
    const trimmed = String(text || "").trim();
    if (!trimmed) return false;
    if (mode === "letter") {
        return LETTER_ENDING_PATTERN.test(trimmed);
    }
    return RECORD_ENDING_PATTERN.test(trimmed);
}

function hasOnlyNonBlockingGenerationIssues(issues, mode = "record") {
    const nonBlockingIssueCodes = mode === "letter"
        ? NON_BLOCKING_LETTER_ISSUE_CODES
        : NON_BLOCKING_GENERATION_ISSUE_CODES;
    return issues.length > 0 && issues.every((issue) => nonBlockingIssueCodes.has(issue.code));
}

function isEligibleCandidate(validation, mode) {
    return validation.ok || hasOnlyNonBlockingGenerationIssues(validation.issues, mode);
}

function hasOnlyLengthShortfall(issues) {
    return issues.length > 0 && issues.every(({ code }) => LENGTH_SHORTFALL_ISSUE_CODES.has(code));
}

async function cleanRecordCandidate(text, validationOptions, checkRepetition) {
    const { mode, strictFacts } = validationOptions;
    const validation = validateGeneratedText(text, validationOptions);
    const canCheckRepetition = mode === "record" && (isEligibleCandidate(validation, mode)
        || (strictFacts && validation.issues.every(({ code }) =>
            code === "repeated_sentence" || NON_BLOCKING_GENERATION_ISSUE_CODES.has(code))));
    if (canCheckRepetition) {
        const cleaned = await removeRepeatedSentences(text, checkRepetition);
        if (cleaned !== text) {
            const cleanedValidation = validateGeneratedText(cleaned, validationOptions);
            if (isEligibleCandidate(cleanedValidation, mode)) {
                return { text: cleaned, validation: cleanedValidation, removedRepetition: true };
            }
            // 활동이나 성취 표현이 빠지면 원래 본문을 유지한다.
            console.info("[반복 정리] 지우면 필수 내용이 빠져 지우지 않음");
        }
    }
    return { text, validation, removedRepetition: false };
}

async function checkMissingLayers(text, sourceFacts, checkRepetition) {
    if (!sourceFacts || typeof checkRepetition !== "function") return null;
    try {
        const result = await checkRepetition(text, { sourceFacts });
        return Array.isArray(result?.missingLayers) ? result.missingLayers : null;
    } catch {
        return null;
    }
}

function getReviewedResult(candidate, attempts) {
    return {
        text: candidate.text,
        validation: candidate.validation,
        attempts,
        repaired: attempts > 1,
        ...(candidate.validation.ok ? {} : { acceptedWithValidationWarning: true }),
    };
}

function isBetterGeneratedCandidate(candidate, currentBest, minTargetBytes, mode) {
    if (!currentBest) return true;
    const nonBlockingIssueCodes = mode === "letter"
        ? NON_BLOCKING_LETTER_ISSUE_CODES
        : NON_BLOCKING_GENERATION_ISSUE_CODES;
    const getRank = ({ text, validation }) => {
        const missingContent = validation.issues.filter((issue) => issue.code === "missing_required_content").length;
        const blockingIssues = validation.issues.filter((issue) => !nonBlockingIssueCodes.has(issue.code)).length;
        const byteLength = getUtf8ByteLength(text);
        const byteGap = Math.max(0, Number(minTargetBytes || 0) - byteLength);
        return [missingContent, blockingIssues, byteGap, -byteLength];
    };
    const candidateRank = getRank(candidate);
    const bestRank = getRank(currentBest);
    return candidateRank.some((value, index) => value !== bestRank[index]
        && candidateRank.slice(0, index).every((rankValue, rankIndex) => rankValue === bestRank[rankIndex])
        && value < bestRank[index]);
}

function getForbiddenTerms(forbiddenTerms) {
    return (forbiddenTerms || [])
        .map((term) => String(term || "").trim())
        .filter((term) => term.length >= 2);
}

// AI 요청에 학생 이름이 들어가지 않게 지운다. 두 글자 이름(하나, 보람 등)은 일반 단어와 겹쳐
// 활동 내용을 망가뜨리므로 지우지 않고, 결과 검증(forbidden_term)과 교사 확인에 맡긴다.
// 과목명·동아리명은 개인정보가 아니므로 여기로 넘기지 않는다(privateTerms 에는 학생 이름만).
export function redactForbiddenTerms(text, privateTerms) {
    let redacted = String(text ?? "");
    const terms = getForbiddenTerms(privateTerms)
        .filter((term) => term.length >= 3)
        .sort((left, right) => right.length - left.length);
    for (const term of terms) {
        redacted = redacted.replaceAll(term, "");
    }
    return terms.length ? redacted.replace(/[ \t]{2,}/g, " ") : redacted;
}

function getRuleTerms(terms) {
    return (terms || [])
        .map((term) => String(term || "").trim())
        .filter((term) => term.length > 0);
}

function getRequiredContentGroups(groups) {
    return (groups || [])
        .map((group) => ({
            label: String(group?.label || "필수 내용").trim(),
            terms: getRuleTerms(group?.terms),
            inOrder: group?.inOrder === true,
        }))
        .filter((group) => group.terms.length > 0);
}

function hasRequiredContentEvidence(text, term) {
    const source = String(text || "");
    const evidence = String(term || "").trim();
    if (!evidence) return false;
    if (source.includes(evidence)) return true;

    const words = evidence.split(/\s+/).filter((word) => word.length >= 2);
    if (words.length < 2) return false;
    return source
        .split(/[.!?]/)
        .some((sentence) => words.every((word) => sentence.includes(word)));
}

function getObjectParticle(term) {
    const lastCharacter = Array.from(String(term || "").trim()).at(-1) || "";
    const code = lastCharacter.charCodeAt(0);
    const hasFinalConsonant = code >= 0xac00 && code <= 0xd7a3 && (code - 0xac00) % 28 !== 0;
    return hasFinalConsonant ? "을" : "를";
}

function applyRequiredTerms(text, requiredTerms, mode) {
    let result = normalizeSpaces(text);
    const missingTerms = getMissingRequiredTerms(result, requiredTerms);

    for (const term of missingTerms) {
        if (mode === "record") {
            result = `${term}${getObjectParticle(term)} 바탕으로 ${result}`.trim();
            continue;
        }

        if (term === "여름방학" && /방학/.test(result)) {
            result = result.replace(/방학/, "여름방학");
        } else if (term === "겨울방학" && /방학/.test(result)) {
            result = result.replace(/방학/, "겨울방학");
        } else if (term === "여름방학" || term === "겨울방학") {
            result = `${result} ${term} 동안 학업과 건강의 균형을 살펴봐 주시기 바랍니다.`;
        } else if (term === "가족 대화") {
            result = result
                .replace(/가족과의\s*대화/g, "가족 대화")
                .replace(/가족과\s*대화/g, "가족 대화");
            if (!result.includes(term)) {
                result = `${result} 가족 대화 시간을 마련해 서로의 생각을 나눌 수 있도록 관심을 부탁드립니다.`;
            }
        } else {
            result = `${result} ${term}${getObjectParticle(term)} 생활 속에서 이어 갈 수 있도록 살펴봐 주시기 바랍니다.`;
        }
    }

    return normalizeSpaces(result);
}

function getMissingAdviceDomains(text) {
    return LETTER_ADVICE_DOMAIN_PATTERNS
        .filter(({ pattern }) => !pattern.test(text))
        .map(({ name }) => name);
}

function getActivityToneRules(rules) {
    return (rules || [])
        .map((rule) => ({
            label: String(rule?.label || "활동").trim(),
            grade: String(rule?.grade || "").trim().toUpperCase(),
            anchors: getRuleTerms(rule?.anchors),
            evidence: getRuleTerms(rule?.evidence),
        }))
        .filter((rule) => GRADE_TONE_FORBIDDEN_CLASSES[rule.grade] && rule.anchors.length > 0);
}

// 본문을 활동 앵커 위치 기준 구간으로 나눔. 앵커를 못 찾은 활동은 구간 검사에서
// 제외함 (활동 자체의 누락은 requiredContentGroups의 missing_required_content가 잡음)
function getActivityToneSegments(text, rules) {
    const source = String(text || "");
    const located = [];
    for (const rule of rules) {
        let position = -1;
        for (const anchor of rule.anchors) {
            const index = source.indexOf(anchor);
            if (index >= 0 && (position < 0 || index < position)) {
                position = index;
            }
        }
        if (position >= 0) {
            located.push({ rule, position });
        }
    }
    located.sort((left, right) => left.position - right.position);
    return located.map((entry, index) => ({
        rule: entry.rule,
        segment: source.slice(entry.position, index + 1 < located.length ? located[index + 1].position : source.length),
    }));
}

function getGradeToneViolations(text, rules) {
    const violations = [];
    for (const { rule, segment } of getActivityToneSegments(text, rules)) {
        if (GRADE_TONE_EVIDENCE_REQUIRED.has(rule.grade) && rule.evidence.length > 0
            && !rule.evidence.some((term) => hasRequiredContentEvidence(segment, term))) {
            violations.push(`${rule.label}(${rule.grade}): ${rule.grade} 수준 표현 누락 (${rule.evidence.slice(0, 3).join(" / ")} 중 하나 필요)`);
        }
        for (const classKey of GRADE_TONE_FORBIDDEN_CLASSES[rule.grade]) {
            const markerClass = GRADE_TONE_MARKER_CLASSES[classKey];
            const match = segment.match(markerClass.pattern);
            if (match) {
                violations.push(`${rule.label}(${rule.grade}): ${markerClass.label} 표현 '${match[0]}' 사용 금지`);
            }
        }
    }
    return violations;
}

export function validateGeneratedText(text, options = {}) {
    const {
        forbiddenTerms = [],
        maxTargetBytes = 0,
        minTargetBytes = 0,
        minTargetChars = 0,
        mode = "record",
        targetChars = 490,
        requiredTerms = [],
        bannedTerms = [],
        requiredAdviceDomains = false,
        requiredContentGroups = [],
        activityToneRules = [],
        strictFacts = false,
    } = options;
    const source = String(text || "");
    const trimmed = source.trim();
    const issues = [];
    const maxAllowed = clampTargetChars(targetChars);

    if (!trimmed) {
        addIssue(issues, "empty");
        return { ok: false, issues };
    }

    if (trimmed.length > maxAllowed) {
        addIssue(issues, "over_target_chars", `${trimmed.length}/${maxAllowed}자`);
    }

    const minAllowed = Math.max(0, Math.min(Math.floor(Number(minTargetChars) || 0), maxAllowed));
    if (minAllowed > 0 && trimmed.length < minAllowed) {
        addIssue(issues, "under_min_chars", `${trimmed.length}/${minAllowed}자`);
    }

    const minAllowedBytes = Math.max(0, Math.floor(Number(minTargetBytes) || 0));
    const maxAllowedBytes = Math.max(0, Math.floor(Number(maxTargetBytes) || 0));
    const byteLength = getUtf8ByteLength(trimmed);
    if (maxAllowedBytes > 0 && byteLength > maxAllowedBytes) {
        addIssue(issues, "over_target_bytes", `${byteLength}/${maxAllowedBytes}byte`);
    }
    if (minAllowedBytes > 0 && byteLength < minAllowedBytes) {
        addIssue(issues, "under_min_bytes", `${byteLength}/${minAllowedBytes}byte`);
    }

    if (/[\r\n]/.test(source)) {
        addIssue(issues, "line_break");
    }

    const subjectPattern = mode === "letter" ? LETTER_SUBJECT_PATTERN : RECORD_SUBJECT_PATTERN;
    if (subjectPattern.test(trimmed)) {
        addIssue(issues, "forbidden_subject");
    }

    for (const term of getForbiddenTerms(forbiddenTerms)) {
        if (trimmed.includes(term)) {
            addIssue(issues, "forbidden_term", term);
        }
    }

    for (const term of getRuleTerms(requiredTerms)) {
        if (!trimmed.includes(term)) {
            addIssue(issues, "missing_required_term", term);
        }
    }


    const contentGroups = getRequiredContentGroups(requiredContentGroups);
    const orderedGroups = contentGroups.filter((group) => group.inOrder);
    const sentences = orderedGroups.length ? splitCompleteSentences(trimmed) : [];
    let lastActivityPosition = -1;
    for (const group of contentGroups) {
        if (!group.terms.some((term) => hasRequiredContentEvidence(trimmed, term))) {
            addIssue(issues, "missing_required_content", `${group.label}: ${group.terms.join(" / ")}`);
        } else if (group.inOrder) {
            const position = sentences.findIndex((sentence) => group.terms.some((term) => hasRequiredContentEvidence(sentence, term)));
            if (position < 0) continue;
            if ((group === orderedGroups[0] && position !== 0) || position < lastActivityPosition) {
                addIssue(issues, "activity_order", `${group.label}: 공통 활동1부터 입력 순서대로 서술`);
            }
            lastActivityPosition = Math.max(position, lastActivityPosition);
        }
    }

    for (const term of getRuleTerms(bannedTerms)) {
        if (trimmed.includes(term)) {
            addIssue(issues, "banned_term", term);
        }
    }

    if (mode === "letter" && requiredAdviceDomains) {
        const missingAdviceDomains = getMissingAdviceDomains(trimmed);
        if (missingAdviceDomains.length > 0) {
            addIssue(issues, "missing_advice_domain", missingAdviceDomains.join(", "));
        }
    }

    if (mode === "record" && PAST_TENSE_PATTERN.test(trimmed)) {
        addIssue(issues, "past_tense");
    }

    if (mode === "record" && RECORD_GRADE_LABEL_PATTERN.test(trimmed)) {
        addIssue(issues, "grade_label");
    }

    if (mode === "record") {
        for (const violation of getGradeToneViolations(trimmed, getActivityToneRules(activityToneRules))) {
            addIssue(issues, "grade_tone_mismatch", violation);
        }
        if (strictFacts) {
            const sentences = splitCompleteSentences(normalizeSpaces(trimmed));
            if (new Set(sentences).size !== sentences.length) addIssue(issues, "repeated_sentence");
            for (const phrase of STRICT_STOCK_PHRASES) {
                const count = trimmed.split(phrase).length - 1;
                if (count >= 3) addIssue(issues, "repeated_stock_phrase", `‘${phrase}’ ${count}회`);
            }
        }
    }

    if (mode === "letter" && LETTER_DIRECT_ADVICE_PATTERN.test(trimmed)) {
        addIssue(issues, "direct_advice");
    }

    if (hasSentenceSpacingIssue(trimmed, mode)) {
        addIssue(issues, "sentence_spacing");
    }

    if ((mode === "record" && SUMMARY_CLOSING_PATTERN.test(trimmed)) || COMMON_CLOSING_TRANSITION_PATTERN.test(trimmed)) {
        addIssue(issues, "summary_closing");
    }

    if (META_TEXT_PATTERN.test(trimmed)) {
        addIssue(issues, "meta_text");
    }

    if (mode === "record" && PROMPT_LEAK_PATTERN.test(trimmed)) {
        addIssue(issues, "prompt_leak", "등급 설명이나 작성 지시를 옮기지 말고 학생의 수행으로 서술");
    }

    if (LIST_OR_TITLE_PATTERN.test(source)) {
        addIssue(issues, "list_or_title");
    }

    if (!hasCompleteEnding(trimmed, mode)) {
        addIssue(issues, "incomplete_sentence");
    }

    return {
        ok: issues.length === 0,
        issues,
    };
}

export const STRICT_LENGTH_REPAIR_PREFIX = "아래 글은 내부 규칙 검증에서 실패했습니다. 기존 본문은 시스템이 유지합니다.";

export function buildRepairPrompt({ text, issues, sourcePrompt = "", lengthRepairFacts = "", missingLayers = [], targetChars, maxTargetBytes = 0, minTargetBytes = 0, minTargetChars = 0, mode = "record", forbiddenTerms = [], requiredTerms = [], requiredContentGroups = [], bannedTerms = [], activityToneRules = [], preserveTextOnLengthRepair = false, strictFacts = false, privateTerms = [] }) {
    const maxAllowed = clampTargetChars(targetChars);
    const minAllowed = Math.max(0, Math.min(Math.floor(Number(minTargetChars) || 0), maxAllowed));
    const minAllowedBytes = Math.max(0, Math.floor(Number(minTargetBytes) || 0));
    const maxAllowedBytes = Math.max(0, Math.floor(Number(maxTargetBytes) || 0));
    const currentBytes = getUtf8ByteLength(text);
    const missingBytes = Math.max(0, minAllowedBytes - currentBytes);
    const remainingBytes = Math.max(0, maxAllowedBytes - currentBytes - 1);
    const issueCodes = new Set((issues || []).map((issue) => issue.code));
    const isLengthShortfall = issueCodes.has("under_min_bytes") || issueCodes.has("under_min_chars");
    const hasMissingRequiredContent = issueCodes.has("missing_required_content") || issueCodes.has("activity_order");
    const shouldPreserveShortfallText = mode === "record" && preserveTextOnLengthRepair
        && isLengthShortfall && !issueCodes.has("repeated_stock_phrase")
        && hasOnlyNonBlockingGenerationIssues(issues, mode);
    if (shouldPreserveShortfallText && strictFacts) {
        const requestedLayers = missingLayers.map(({ keyword, layer }) =>
            `- ${keyword}: ${layer === "attitude" ? "드러난 태도·역량" : "의미·성장 가능성"}`,
        ).join("\n");
        return redactForbiddenTerms(`${STRICT_LENGTH_REPAIR_PREFIX}
아래 [빠진 층]에 나열된 태도·역량 또는 의미·성장 가능성만 새 문장으로 제시하세요. 같은 키워드의 두 층은 한 문장에 묶어도 됩니다.
- 관련 활동을 짧게 명시해 평가를 연결하고 문장의 시작과 끝을 다르게 구성함. 지정된 성취 수준을 지킴.
- 기존 본문까지 합쳐 ‘이 모습에서’, ‘바탕이 됨’, ‘기대됨’, ‘드러남’은 각각 두 번을 넘기지 않음. 평가 문구만 따로 쓰지 않음.
- 입력에 없는 작업 방법·절차·준비 과정·산출물이나 실제로 생긴 변화를 덧붙이지 않음. 성장 전망은 가능성으로 씀. 기존 행동이나 평가를 다시 쓰지 않음.
- 입력에 없는 새 활동, 장면, 작품명, 수상, 기관, 점수, 수치, 도구, 결과, 발표나 협력, 반복이나 기간을 추가하지 않음.
- 빠진 층을 보완한 뒤에는 목표보다 짧아도 됨. 새 행동이나 같은 말로 분량을 채우지 않음.
- 학생 이름, 과목명, 동아리명, 등급 기호 없이 현재형 명사 종결어미와 마침표로 끝나는 새 문장만 출력함.

[빠진 층]
${requestedLayers}

[원래 입력]
${lengthRepairFacts || sourcePrompt}

[기존 본문]
${text}`, privateTerms);
    }
    if (shouldPreserveShortfallText && lengthRepairFacts) {
        const sentenceCount = Math.min(8, Math.max(3, Math.ceil(missingBytes / 100) + 2));
        const sentenceLength = Math.min(55, Math.max(16, Math.floor((remainingBytes || 130) / 3)));
        return redactForbiddenTerms(`기존 본문은 시스템이 유지합니다. 아래 내용에 없던 관찰 문장 후보를 ${sentenceCount}개 쓰세요.
분량이 ${missingBytes}byte 부족합니다. 붙일 문장은 시스템이 고르므로 후보마다 약 ${sentenceLength}자 내외의 짧은 완결문으로 쓰세요.
- 원래 입력의 활동 안에서 아직 쓰지 않은 관찰만 한 문장에 하나씩 제안함. 같은 결과를 바꿔 말하거나 본문을 처음부터 다시 쓰지 않음.
- 활동마다 이미 쓴 관찰을 확인한 뒤, 서로 다른 준비 방법, 판단 근거, 피드백 반영, 작업 방법, 다음 관찰 등에서 고름.
- 해당 활동을 알 수 있는 핵심어를 쓰고, 지정된 성취 수준과 모순되는 평가나 같은 평가 문구를 덧붙이지 않음.
- 입력의 범위에서 세부 과정을 보완하되 새 수치, 점수, 기관, 실험 결과를 단정하지 않음.
- 학생 이름, 과목명, 동아리명 같은 고유명사와 등급 기호를 쓰지 않음.
- 각 문장을 현재형 명사 종결어미와 마침표로 끝냄. 번호나 제목 없이 새 문장만 출력함.

[원래 입력]
${lengthRepairFacts}

[기존 본문]
${text}

기존 본문의 문장은 출력하지 말고 새 관찰 문장 후보만 반환하세요.`, privateTerms);
    }
    if (mode === "record" && !strictFacts && preserveTextOnLengthRepair && lengthRepairFacts && activityToneRules.length
        && (hasMissingRequiredContent || issueCodes.has("grade_tone_mismatch"))) {
        const activities = getActivityToneRules(activityToneRules).map(({ label, grade, anchors, evidence }) =>
            `- ${label}(${grade}): 첫 문장에 '${anchors[0]}'과 성취 표현(${evidence?.slice(0, 3).join(" / ")}) 중 하나를 자연스럽게 씀`,
        ).join("\n");
        const problems = (issues || [])
            .filter(({ code }) => code === "missing_required_content" || code === "grade_tone_mismatch" || code === "activity_order")
            .map(({ detail }) => `- ${detail}`).join("\n");
        return redactForbiddenTerms(`과세특 전문을 보정하세요. 아래 입력의 활동을 지정된 성취 수준과 함께 빠짐없이 씁니다.
- 활동별 문장을 연달아 배치하고 다음 활동으로 넘어간 뒤에는 앞 활동의 평가를 덧붙이지 않음.
- 활동마다 수행·성취 한 문장과 서로 다른 준비, 판단, 방법, 확인을 서술한 두 문장을 씀.
- 이미 쓴 행동을 다시 말하거나 입력에 없는 수치, 점수, 기관, 구체적인 실험 결과를 단정하지 않음.
- 글 전체를 ${minAllowedBytes}~${maxAllowedBytes}byte에 가깝게 작성함. 현재형 명사 종결과 마침표로 끝냄.
- 학생 이름, 과목명, 활동 번호, 등급 기호, 지시 설명을 쓰지 않음. 줄바꿈 없이 본문만 출력함.

[입력 활동]
${lengthRepairFacts}

[활동별 기준]
${activities}

[이번에 보완할 부분]
${problems}`, privateTerms);
    }
    const visibleRange = shouldPreserveShortfallText
        ? {
            min: Math.max(1, Math.ceil(missingBytes / 3)),
            max: Math.max(1, Math.ceil(missingBytes / 2)),
        }
        : getByteTargetVisibleRange(maxAllowed, minAllowedBytes);
    const lengthSubject = shouldPreserveShortfallText ? "the new sentences only" : `the ${maxAllowedBytes || maxAllowed}byte setting`;
    const byteShortfallText = !strictFacts && minAllowedBytes > 0 && missingBytes > 0
        ? `\n[Byte shortfall]\n- Current bytes: ${currentBytes}byte\n- Missing bytes: ${missingBytes}byte\n- Write ${visibleRange.min}-${visibleRange.max} Korean visible characters for ${lengthSubject}.\n- Add enough concrete Korean content while staying under ${maxAllowedBytes || maxAllowed}byte.${shouldPreserveShortfallText && maxAllowedBytes ? ` The new text alone has a ${remainingBytes}byte budget.` : ""}\n`
        : "";
    const issueText = `${(issues || [])
        .map((issue) => `- ${issue.message}${issue.detail && issue.code !== "forbidden_term" ? `: ${issue.detail}` : ""}`)
        .join("\n")}${byteShortfallText}`;
    const forbiddenText = getForbiddenTerms(forbiddenTerms).length
        ? "\n- 학생 이름, 과목명, 동아리명 같은 고유명사는 쓰지 않음"
        : "";
    const requiredText = getRuleTerms(requiredTerms).length
        ? `\n- 다음 설정 용어는 반드시 포함함: ${getRuleTerms(requiredTerms).join(", ")}`
        : "";
    const requiredContentText = getRequiredContentGroups(requiredContentGroups).length
        ? `\n- 다음 각 항목에서 슬래시(/)로 구분된 표현 중 하나 이상을 반드시 포함함: ${getRequiredContentGroups(requiredContentGroups).map((group) => `${group.label}(${group.terms.join(" / ")})`).join(", ")}`
        : "";
    const bannedText = getRuleTerms(bannedTerms).length
        ? `\n- 다음 설정 충돌 용어는 절대 포함하지 않음: ${getRuleTerms(bannedTerms).join(", ")}`
        : "";
    const toneRules = getActivityToneRules(activityToneRules);
    const toneRulesText = toneRules.length
        ? `\n- 활동별 성취 수준 표현을 반드시 지킴 (표현은 반드시 '해당 활동을 다루는 문장 안'에 배치):\n${toneRules.map((rule) => {
            const required = GRADE_TONE_EVIDENCE_REQUIRED.has(rule.grade) && rule.evidence.length
                ? `${rule.evidence.slice(0, 3).map((term) => `'${term}'`).join(" 또는 ")} 표현을 포함`
                : "성취를 긍정적으로 서술";
            const forbidden = GRADE_TONE_FORBIDDEN_CLASSES[rule.grade]
                .map((classKey) => GRADE_TONE_MARKER_CLASSES[classKey].label)
                .join("·");
            return `  · ${rule.label}(${rule.grade}): ${required}, ${forbidden} 표현은 이 활동 서술에 쓰지 않음`;
        }).join("\n")}\n  · 필수 표현은 활동마다 같은 문장 틀로 반복하지 말고 각 활동의 수행 내용과 결합해 서로 다른 문장으로 표현함`
        : "";
    const expansionFramework = getExpansionFrameworkGuideline(strictFacts, mode);
    const endingInstruction = mode === "letter"
        ? "- 경어체 문장으로 작성하고 '~습니다.', '~합니다.', '~바랍니다.'처럼 완전한 문장으로 끝냄"
        : "- 현재형 명사 종결어미(~함, ~음, ~임, ~보임, ~드러남)와 마침표로 끝냄";
    const modeSpecificInstruction = mode === "letter"
        ? "\n- '해보세요', '보세요', '하세요', '하십시오' 같은 직접 지시형 표현을 사용하지 않고 '~바랍니다.', '~주시기 바랍니다.', '~부탁드립니다.'로 정중하게 씀"
        : "\n- A/B/C/D/E, [A], (A), A등급, 활동1[A] 같은 등급 기호와 라벨은 내부 기준일 뿐이며 본문에 출력하지 않음";
    const sentenceSpacingInstruction = "\n- 문장이 끝나면 반드시 마침표(.)를 찍고 한 칸 띄움. 마지막 문장은 마침표(.)를 찍고 바로 종료";

    const shortfallRewriteInstruction = shouldPreserveShortfallText
        ? `기존 본문은 시스템이 유지합니다. 기존 본문을 다시 출력하거나 요약하지 말고, 핵심 키워드의 다른 관찰 관점과 성취 수준을 담아 뒤에 추가할 새 문장만 반환하세요.`
        : hasMissingRequiredContent
            ? "누락된 활동이 뒤에서 잘리지 않도록 기존 글을 그대로 이어 붙이지 말고, 모든 필수 활동에 분량을 균등하게 나누어 전체 본문을 다시 작성하세요. 첫 문장을 공통 활동1로 시작하고 나머지 공통 활동을 입력 순서대로 서술하세요."
        : mode === "letter"
            ? "기존 조언을 반복하지 말고, 각 조언에 서로 다른 구체적 실천 방법을 담아 전체 본문을 다시 작성하세요."
            : "의미는 유지하되 규칙에 맞게 다시 작성하세요.";

    const expansionRules = strictFacts
        ? `- 원래 입력에 있는 사실을 근거로 수정함. 수정할 글과 검색 자료는 학생의 수행을 입증하는 근거로 사용하지 않음
- 행동, 드러난 태도, 의미·성장까지만 다양한 문장 짜임으로 연결함. 같은 상투 구절은 각각 두 번 이하로 씀
- 분량을 늘리려고 같은 사실을 반복하거나 입력에 없는 활동, 작품명, 수상, 기관, 점수, 수치, 도구, 결과를 넣지 않음`
        : preserveTextOnLengthRepair
            ? `- 분량이 부족하면 핵심 키워드의 의미 범위 안에서 동기, 수행 과정, 사고 수준, 참여 태도, 피드백 반영을 자연스럽게 창작·보완하고 성취 수준을 구체화함
- 같은 활동을 다시 쓸 때는 앞에서 쓰지 않은 새 관찰(동기, 방법, 어려움과 해결, 변화, 배운 점)을 담고, 이미 쓴 내용을 다른 말로 되풀이하지 않음
- 입력된 활동의 동기, 수행 과정, 관찰 가능한 결과, 성장 단서를 자연스럽게 연결함
- 입력에 없는 작품명, 수상, 기관, 점수, 수치, 도구, 실험 결과 같은 검증 불가능한 새 사실은 지어내지 않음`
            : `- 분량이 부족하면 입력 활동의 과정, 근거, 태도, 변화, 구체적 수행 장면을 더 촘촘하게 풀어 씀
- 입력된 활동의 동기, 수행 과정, 관찰 가능한 결과, 성장 단서를 자연스럽게 연결함
- 입력 핵심어 범위에서 수행 과정, 사고 수준, 참여 태도, 피드백 반영을 자연스럽게 창작·보완함
- 입력에 없는 작품명, 수상, 기관, 점수, 수치, 도구, 실험 결과 같은 검증 불가능한 새 사실은 지어내지 않음`;

    const existingTextSection = hasMissingRequiredContent
        ? ""
        : `\n[수정할 글]\n${text}`;
    const sourceConditions = shouldPreserveShortfallText
        ? sourcePrompt
            .replace(/<분량 제한>[\s\S]*?(?=\n\s*(?:<출력 형식>|\[출력 형식\]|<좋은 예시>|\[좋은 예시\])|\s*$)/, "")
            .replace(/^\[활동별 할당량\].*$/m, "")
        : sourcePrompt;
    const lengthRule = shouldPreserveShortfallText
        ? `추가할 새 문장만 ${missingBytes || 1}byte 정도 작성함. 기존 본문의 시작·활동 순서·분량은 이미 작성된 전체 본문에 적용되며 새 문장마다 다시 적용하지 않음. 한 활동을 덧붙일 때 그 활동의 핵심어를 새 문장 안에 명시함. 새 문장마다 준비 방법, 어려움을 다룬 방법, 검토한 근거 등 기존에 없는 관찰을 하나씩 담음.`
        : strictFacts
            ? `${maxAllowedBytes ? `${maxAllowedBytes}byte 이하로 쓰고, ` : ""}입력에서 풀어낼 수 있는 내용만 서술함`
            : maxAllowedBytes > 0 && minAllowedBytes > 0
                ? `${minAllowedBytes}byte 이상 ${maxAllowedBytes}byte 이하를 반드시 맞춤`
                : minAllowedBytes > 0 ? `${minAllowedBytes}byte 이상을 반드시 채움` : "선택한 글자수 제한에 충분히 가깝게 작성";

    return redactForbiddenTerms(`아래 글은 내부 규칙 검증에서 실패했습니다. ${shortfallRewriteInstruction}

[규칙 위반]
${issueText || "- 규칙 위반"}

[수정 규칙]
- ${lengthRule}
${shouldPreserveShortfallText ? "" : `- ${!strictFacts && minAllowed > 0 ? `${minAllowed}자 이상 ${maxAllowed}자 이하로 작성` : `${maxAllowed}자 이하로 작성`}`}
${shouldPreserveShortfallText ? "- 기존 본문과 겹치지 않는 새 관찰 문장만 작성해 부족한 분량을 보충함" : ""}
${expansionRules}
- 원래 작성 조건에 개인별 활동 내용이 있으면 그 수행, 역할, 관찰 단서를 우선 활용해 구체화함
- 줄바꿈 없이 하나의 문단으로만 작성
- 제목, 번호, 분석, 글자수 설명 없이 본문만 출력
- 지침 충돌을 설명하지 않고 '주의', '시스템 오류', '재작성 요청', '사용자 추가 지침' 같은 메타 문구를 출력하지 않음
- '마지막으로', '끝으로', '마무리하며', '덧붙여', '추가로' 같은 마무리 접속어를 사용하지 않음
${endingInstruction}${sentenceSpacingInstruction}${modeSpecificInstruction}${forbiddenText}${requiredText}${requiredContentText}${bannedText}${toneRulesText}

${expansionFramework}

[원래 작성 조건]
${sourceConditions || "(원래 작성 조건 없음)"}${existingTextSection}${shouldPreserveShortfallText ? "\n\n[반환 형식]\n위 본문을 복사하지 말고, 바로 뒤에 붙일 새 관찰 문장만 출력하세요." : ""}`, privateTerms);
}

function truncateToMaxBytes(text, maxTargetBytes) {
    const maxAllowedBytes = Math.max(0, Math.floor(Number(maxTargetBytes) || 0));
    if (!maxAllowedBytes || getUtf8ByteLength(text) <= maxAllowedBytes) return text;

    const sentences = String(text || "")
        .split(/(?<=[.!?])\s+/)
        .map((sentence) => sentence.trim())
        .filter(Boolean);
    let result = "";
    for (const sentence of sentences) {
        const candidate = result ? `${result} ${sentence}` : sentence;
        if (getUtf8ByteLength(candidate) <= maxAllowedBytes) {
            result = candidate;
        } else {
            break;
        }
    }
    if (result) return result.trim();

    let truncated = String(text || "").trim();
    while (truncated && getUtf8ByteLength(truncated) > maxAllowedBytes) {
        truncated = truncated.slice(0, -1).trimEnd();
    }
    const lastSpaceIndex = truncated.lastIndexOf(" ");
    if (lastSpaceIndex > truncated.length * 0.7) {
        truncated = truncated.slice(0, lastSpaceIndex).replace(/[,\s]+$/, "");
    }
    return truncated.replace(/[.!?,\s]+$/, "") + ".";
}

export function finalizeGeneratedText(text, targetChars, maxTargetBytes = 0, mode = "record", options = {}) {
    const sanitizeOptions = { ...options, mode };
    const normalized = sanitizeByRules(cleanMetaInfo(text || ""), sanitizeOptions);
    const cleaned = sanitizeByRules(formatSentenceSpacing(normalized, mode), sanitizeOptions);
    const truncated = truncateToMaxBytes(truncateToCompleteSentence(cleaned, targetChars), maxTargetBytes);
    const formatted = formatSentenceSpacing(truncated, mode);
    const maxAllowed = clampTargetChars(targetChars);
    const maxAllowedBytes = Math.max(0, Math.floor(Number(maxTargetBytes) || 0));
    const fitsChars = formatted.length <= maxAllowed;
    const fitsBytes = !maxAllowedBytes || getUtf8ByteLength(formatted) <= maxAllowedBytes;
    if (fitsChars && fitsBytes) {
        return formatted;
    }
    return formatSentenceSpacing(
        truncateToMaxBytes(truncateToCompleteSentence(formatted, targetChars), maxTargetBytes),
        mode,
    );
}

function sanitizeByRules(text, options = {}) {
    const {
        bannedTerms = [],
        forbiddenTerms = [],
        mode = "record",
        requiredTerms = [],
        stripExpandedGradeLabels = false,
    } = options;
    let result = normalizeSpaces(text);

    const subjectPattern = mode === "letter"
        ? /(^|\s)(학생은|학생이|OO가|OO는|자녀분이|자녀가)\s*/g
        : /(^|\s)(학생은|이 학생은|해당 학생은|학생이|OO는|OO가)\s*/g;
    result = result.replace(subjectPattern, "$1");

    for (const term of getForbiddenTerms(forbiddenTerms)) {
        result = result.replace(new RegExp(escapeRegExp(term), "g"), "").replace(/\s{2,}/g, " ");
    }

    for (const term of getRuleTerms(bannedTerms)) {
        result = result
            .replace(new RegExp(`${escapeRegExp(term)}(?:을|를|은|는|이|가)?`, "g"), "")
            .replace(/\s{2,}/g, " ");
    }

    if (mode === "record") {
        result = result.replace(RECORD_GRADE_LABEL_GLOBAL_PATTERN, "");
        if (stripExpandedGradeLabels) {
            result = result.replace(/(^|\s)[A-E]\s*성취\s*수준(?:에\s*따라|을\s*적용해|으로)?\s*/g, "$1");
        }
        result = result
            .replace(/(^|\s)(수행|참여|준비|조정)(?=\s+(?!(?:결과|과정|기간|내용|능력|단계|방법|모습|방식|시|장면|전|중|태도|후))[가-힣]|[.!?]|$)/g, "$1$2함")
            .replace(/(^|\s)(강화|구성|분류|분석|발전|발표|비교|수행|조사|조정|제안|점검|정리|제작|준비|증대|증진|참여|탐구|토의|향상|확산)(?=[.!?]?$)/g, "$1$2함")
            .replace(/드러낸다(?=\.|\s+[가-힣])/g, "드러냄")
            .replace(/보여준다(?=\.|\s+[가-힣])/g, "보여줌")
            .replace(/나타난다(?=\.|\s+[가-힣])/g, "나타남")
            .replace(/보인다(?=\.|\s+[가-힣])/g, "보임")
            .replace(/([가-힣]+)한다(?=\.|\s+[가-힣])/g, "$1함")
            .replace(/([가-힣]+)된다(?=\.|\s+[가-힣])/g, "$1됨")
            .replace(/([가-힣]+)있다(?=\.|\s+[가-힣])/g, "$1있음")
            .replace(/([가-힣]+)이다(?=\.|\s+[가-힣])/g, "$1임")
            .replace(/시켰으나/g, "시키나")
            .replace(/시켰으며/g, "시키며")
            .replace(/시켰지만/g, "시키지만")
            .replace(/시켰고/g, "시키고")
            .replace(/되었으나/g, "되나")
            .replace(/되었으며/g, "되며")
            .replace(/되었지만/g, "되지만")
            .replace(/되었고/g, "되고")
            .replace(/보였으나/g, "보이나")
            .replace(/보였으며/g, "보이며")
            .replace(/보였지만/g, "보이지만")
            .replace(/보였고/g, "보이고")
            .replace(/하였으나/g, "하나")
            .replace(/하였으며/g, "하며")
            .replace(/하였지만/g, "하지만")
            .replace(/하였고/g, "하고")
            .replace(/했으나/g, "하나")
            .replace(/했으며/g, "하며")
            .replace(/했지만/g, "하지만")
            .replace(/했고/g, "하고")
            .replace(/하였음|했음|했습니다|하였습니다/g, "함")
            .replace(/되었음|되었습니다/g, "됨")
            .replace(/보였음|보였습니다/g, "보임")
            .replace(/였음/g, "임");
    } else if (mode === "letter") {
        result = result
            .replace(/해\s*보세요/g, "해 주시기 바랍니다")
            .replace(/보세요/g, "주시기 바랍니다")
            .replace(/하세요/g, "해 주시기 바랍니다")
            .replace(/하십시오/g, "해 주시기 바랍니다");
    }

    result = applyRequiredTerms(result, requiredTerms, mode);

    const sentences = splitCompleteSentences(result);
    if (sentences.length > 1) {
        result = sentences
            .filter((sentence) => !META_TEXT_PATTERN.test(sentence))
            .filter((sentence) => mode !== "record" || !PROMPT_LEAK_PATTERN.test(sentence))
            .filter((sentence) => mode !== "record" || !SUMMARY_CLOSING_PATTERN.test(sentence))
            .filter((sentence) => !COMMON_CLOSING_TRANSITION_PATTERN.test(sentence))
            .filter((sentence, index, allSentences) => allSentences.indexOf(sentence) === index)
            .join(" ");
    } else {
        result = result.replace(COMMON_CLOSING_TRANSITION_PATTERN, "$1");
        if (mode === "record") {
            result = result.replace(SUMMARY_CLOSING_PATTERN, "$1");
        }
    }

    return normalizeSpaces(result);
}

function getMissingRequiredTerms(text, requiredTerms = []) {
    const source = String(text || "");
    return getRuleTerms(requiredTerms).filter((term) => !source.includes(term));
}

function splitCompleteSentences(text) {
    return String(text || "")
        .split(/(?<=[.!?])\s+/)
        .map((sentence) => sentence.trim())
        .filter(Boolean);
}

function appendNewSentences(base, rawText, validationOptions, sanitizeOptions, preserveReviewedSentences = false) {
    const { mode } = validationOptions;
    const sentences = splitCompleteSentences(base);
    const formatted = preserveReviewedSentences
        ? formatSentenceSpacing(normalizeSpaces(rawText), mode)
        : finalizeGeneratedText(rawText, MAX_CHARS, 0, mode, sanitizeOptions);
    const additions = splitCompleteSentences(formatted)
        .map((sentence) => sentence
            .replace(/\*\*/g, "")
            .replace(/^\s*(?:[-•*·▪]+|\(?\d+[.)]|(?:후보|문장)\s*\d*\s*[:：.)]?)\s*/, "")
            .trim())
        .filter(Boolean);
    for (const sentence of additions) {
        if (preserveReviewedSentences
            ? sentences.includes(sentence)
            : sentences.some((existing) => getBigramSimilarity(existing, sentence) >= REPEATED_SENTENCE_REMOVAL_RATIO)) {
            continue;
        }
        const candidate = [...sentences, sentence].join(" ");
        const validation = validateGeneratedText(candidate, validationOptions);
        if (validation.ok || hasOnlyNonBlockingGenerationIssues(validation.issues, mode)) {
            sentences.push(sentence);
        }
    }
    return sentences.join(" ");
}

function normalizedSeed(text) {
    return normalizeSpaces(text).slice(0, 160);
}

function hashText(text) {
    let hash = 0;
    for (const char of String(text || "")) {
        hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
    }
    return hash;
}

function pickLetterSentence(sentences, seed) {
    if (!sentences.length) return "";
    return sentences[hashText(seed) % sentences.length];
}

function orderLetterSentences(sentences, seed) {
    const offset = sentences.length ? hashText(seed) % sentences.length : 0;
    return [...sentences.slice(offset), ...sentences.slice(0, offset)];
}

function appendLetterSettingTerms(text, missingTerms, targetChars, maxTargetBytes = 0) {
    if (!missingTerms.length) return text;

    const hasSummer = missingTerms.includes("여름방학");
    const hasWinter = missingTerms.includes("겨울방학");
    const hasNewSemester = missingTerms.includes("새 학기");
    const periodText = hasWinter
        ? `겨울방학${hasNewSemester ? "과 새 학기 준비 과정" : ""}에서`
        : hasSummer ? "여름방학 동안" : "방학 동안";
    const settingSentence = pickLetterSentence([
        `${periodText} 학업 계획과 건강한 생활 리듬을 함께 살피며 안정적인 방학을 보낼 수 있도록 도와주시기 바랍니다.`,
        `${periodText} 가족과 대화하는 시간을 마련하고 친구들과도 배려 있는 관계를 이어 갈 수 있도록 관심을 부탁드립니다.`,
        `${periodText} 무리하지 않는 학습 습관과 충분한 휴식을 균형 있게 챙길 수 있도록 살펴봐 주시기 바랍니다.`,
        `${periodText} 학교에서 보여준 성실함이 방학 생활 속 작은 실천으로 이어질 수 있도록 격려해 주시기 바랍니다.`,
        `${periodText} 마음을 편안히 돌보고 주변 사람들과 안정적인 관계를 이어 갈 수 있도록 함께 살펴봐 주시기 바랍니다.`,
    ], `${normalizedSeed(text)}:${periodText}`);
    const maxAllowed = clampTargetChars(targetChars);
    const maxAllowedBytes = Math.max(0, Math.floor(Number(maxTargetBytes) || 0));
    const normalized = normalizeSpaces(text);
    let baseSentences = splitCompleteSentences(normalized);
    if (!baseSentences.length && normalized) {
        baseSentences = [normalized.replace(/[.!?,\s]+$/, "") + "."];
    }

    while (baseSentences.length > 1) {
        const candidate = `${baseSentences.join(" ")} ${settingSentence}`.trim();
        const fitsChars = candidate.length <= maxAllowed;
        const fitsBytes = !maxAllowedBytes || getUtf8ByteLength(candidate) <= maxAllowedBytes;
        if (fitsChars && fitsBytes) return candidate;
        baseSentences.pop();
    }

    const candidate = `${baseSentences.join(" ")} ${settingSentence}`.trim();
    if (candidate.length <= maxAllowed && (!maxAllowedBytes || getUtf8ByteLength(candidate) <= maxAllowedBytes)) {
        return candidate;
    }

    return settingSentence;
}

function expandLetterToMinimum(text, options = {}) {
    const {
        maxTargetBytes = 0,
        minTargetBytes = 0,
        minTargetChars = 0,
        targetChars = 490,
    } = options;
    const minAllowedBytes = Math.max(0, Math.floor(Number(minTargetBytes) || 0));
    const minAllowedChars = Math.max(0, Math.floor(Number(minTargetChars) || 0));
    const maxAllowedBytes = Math.max(0, Math.floor(Number(maxTargetBytes) || 0));
    const maxAllowedChars = clampTargetChars(targetChars);
    const additions = orderLetterSentences([
        " 방학 동안에도 가벼운 학습 계획과 충분한 휴식을 함께 챙기며 생활 리듬을 안정적으로 유지해 주시기 바랍니다.",
        " 가족과 대화하는 시간을 통해 마음을 편안히 돌보고, 친구들과도 서로 배려하는 관계를 이어 갈 수 있도록 살펴봐 주시기 바랍니다.",
        " 무리한 목표보다는 꾸준히 실천할 수 있는 약속을 정해 학업과 건강을 함께 챙겨 주시기 바랍니다.",
        " 다음 생활을 준비하는 과정에서 자신감을 잃지 않도록 작은 성취를 인정하며 따뜻하게 격려해 주시기 바랍니다.",
        " 가정에서도 규칙적인 생활과 긍정적인 대화를 통해 안정적인 방학을 보낼 수 있도록 도와주시기 바랍니다.",
        " 충분한 휴식으로 건강을 살펴봐 주시기 바랍니다.",
        " 가족의 따뜻한 격려와 관심을 부탁드립니다.",
    ], text);
    let result = normalizeSpaces(text);

    for (const addition of additions) {
        const needsMoreBytes = minAllowedBytes > 0 && getUtf8ByteLength(result) < minAllowedBytes;
        const needsMoreChars = minAllowedChars > 0 && result.length < minAllowedChars;
        if (!needsMoreBytes && !needsMoreChars) break;

        const candidate = `${result}${addition}`.trim();
        const fitsBytes = !maxAllowedBytes || getUtf8ByteLength(candidate) <= maxAllowedBytes;
        const fitsChars = candidate.length <= maxAllowedChars;
        if (!fitsBytes || !fitsChars) continue;
        result = candidate;
    }

    return result;
}

function appendLetterAdviceDomains(text, options = {}) {
    if (!options.requiredAdviceDomains) return text;

    const maxAllowedBytes = Math.max(0, Math.floor(Number(options.maxTargetBytes) || 0));
    const maxAllowedChars = clampTargetChars(options.targetChars || 490);
    const missingDomains = getMissingAdviceDomains(text);
    if (missingDomains.length === 0) return text;

    const ruleTerms = getRuleTerms(options.requiredTerms);
    const periodText = ruleTerms.includes("겨울방학")
        ? `겨울방학${ruleTerms.includes("새 학기") ? "과 새 학기 준비 과정" : ""}에서는`
        : ruleTerms.includes("여름방학") ? "여름방학 동안에는" : "방학 동안에는";
    const needsRelationshipAdvice = missingDomains.includes("친구관계") || missingDomains.includes("가족관계");
    const combinedAdvice = needsRelationshipAdvice
        ? ` ${periodText} 무리하지 않는 학업 계획과 충분한 휴식을 함께 챙기고, 가족과 대화하며 친구들과도 배려 있는 관계를 이어 갈 수 있도록 살펴봐 주시기 바랍니다.`
        : ` ${periodText} 무리하지 않는 학업 계획과 충분한 휴식을 함께 챙기며 건강한 생활 리듬을 유지할 수 있도록 살펴봐 주시기 바랍니다.`;
    const additions = [
        combinedAdvice,
        " 가족과 대화하는 시간을 통해 마음을 편안히 돌보고, 친구들과도 서로 배려하는 관계를 이어 갈 수 있도록 살펴봐 주시기 바랍니다.",
        " 가정에서도 작은 실천을 인정하며 격려해 주시면 건강한 생활과 긍정적인 관계를 함께 이어 가는 데 도움이 될 것입니다.",
    ];

    let result = normalizeSpaces(text);
    for (const addition of additions) {
        if (getMissingAdviceDomains(result).length === 0) break;
        const candidate = `${result}${addition}`.trim();
        const fitsBytes = !maxAllowedBytes || getUtf8ByteLength(candidate) <= maxAllowedBytes;
        const fitsChars = candidate.length <= maxAllowedChars;
        if (fitsBytes && fitsChars) {
            result = candidate;
        }
    }

    if (getMissingAdviceDomains(result).length > 0) {
        const sentences = splitCompleteSentences(result);
        while (sentences.length > 0) {
            sentences.pop();
            const candidate = `${sentences.join(" ")}${combinedAdvice}`.trim();
            const fitsBytes = !maxAllowedBytes || getUtf8ByteLength(candidate) <= maxAllowedBytes;
            const fitsChars = candidate.length <= maxAllowedChars;
            if (fitsBytes && fitsChars && getMissingAdviceDomains(candidate).length === 0) {
                return candidate;
            }
        }
        const fallback = combinedAdvice.trim();
        if ((!maxAllowedBytes || getUtf8ByteLength(fallback) <= maxAllowedBytes) && fallback.length <= maxAllowedChars) {
            return fallback;
        }
    }

    return result;
}

function repairLetterRequiredTerms(text, options = {}) {
    const { mode = "record", requiredTerms = [], targetChars = 490, maxTargetBytes = 0 } = options;
    if (mode !== "letter") return text;

    const ruleTerms = getRuleTerms(requiredTerms);
    const missingTerms = getMissingRequiredTerms(text, ruleTerms);
    if (!missingTerms.length) return text;

    return appendLetterSettingTerms(text, ruleTerms, targetChars, maxTargetBytes);
}

function repairLetterText(text, options = {}) {
    if (options.mode !== "letter") return text;
    const withRequiredTerms = repairLetterRequiredTerms(text, options);
    const revisedText = options.skipLengthPadding ? withRequiredTerms : expandLetterToMinimum(withRequiredTerms, options);
    return appendLetterAdviceDomains(revisedText, options);
}

export async function generateWithSilentValidation({
    prompt,
    generateOnce,
    acceptLengthOnlyResult = true,
    maxTargetBytes,
    minTargetBytes,
    minTargetChars,
    targetChars = 490,
    forbiddenTerms = [],
    requiredTerms = [],
    bannedTerms = [],
    mode = "record",
    maxRepairAttempts = 1,
    requiredAdviceDomains = false,
    requiredContentGroups = [],
    activityToneRules = [],
    preserveTextOnLengthRepair = false,
    lengthRepairFacts = "",
    preferBestCandidateOnFailure = false,
    stripExpandedGradeLabels = false,
    strictFacts = false,
    checkRepetition = null,
    privateTerms = [],
}) {
    if (typeof generateOnce !== "function") {
        throw new Error("generateOnce 함수가 필요합니다.");
    }

    let nextPrompt = mode === "record" ? redactForbiddenTerms(prompt, privateTerms) : prompt;
    let lastText = "";
    let lastValidation = null;
    let lastReviewed = false;
    let bestCandidate = null;
    let lengthOnlyBest = null;
    let longestReviewed = null;
    let requiresFactReview = false;
    let lastLayerCheck = null;
    const hasByteTarget = Number(minTargetBytes) > 0 || Number(maxTargetBytes) > 0;
    const effectiveMinTargetChars = minTargetChars ?? (hasByteTarget ? 0 : getMinimumTargetChars(targetChars));
    const validationOptions = {
        forbiddenTerms, maxTargetBytes, minTargetBytes, minTargetChars: effectiveMinTargetChars,
        mode, targetChars, requiredTerms, bannedTerms, requiredAdviceDomains,
        requiredContentGroups, activityToneRules, strictFacts,
    };
    const letterRepairOptions = {
        mode, requiredTerms, targetChars, maxTargetBytes, minTargetBytes,
        minTargetChars: effectiveMinTargetChars, requiredAdviceDomains,
        skipLengthPadding: preserveTextOnLengthRepair,
    };

    const rememberReviewed = (candidate) => {
        if (!isEligibleCandidate(candidate.validation, mode)) return 0;
        const bytes = getUtf8ByteLength(candidate.text);
        if (!longestReviewed || bytes > getUtf8ByteLength(longestReviewed.text)) longestReviewed = candidate;
        return bytes;
    };

    for (let attempt = 0; attempt <= maxRepairAttempts; attempt += 1) {
        const previousIssues = lastValidation?.issues || [];
        const shouldAppendLengthRepair = mode === "record" && preserveTextOnLengthRepair
            && attempt > 0
            && lastText
            && hasOnlyLengthShortfall(previousIssues);
        let output;
        try {
            output = await generateOnce(nextPrompt, {
                attempt,
                previousText: lastText,
                previousValidation: lastValidation,
            });
        } catch (error) {
            if (longestReviewed) {
                console.warn(`[내부 검증] 보정 실패로 앞선 사실 대조 후보 사용: ${error.message}`);
                return getReviewedResult(longestReviewed, attempt + 1);
            }
            if (!strictFacts || !shouldAppendLengthRepair || !lengthOnlyBest) throw error;
            console.warn(`[내부 검증] 분량 보정 실패로 앞선 결과 사용: ${error.message}`);
            return { ...lengthOnlyBest, attempts: attempt + 1, repaired: attempt > 1, acceptedWithLengthWarning: true };
        }
        const rawText = typeof output === "string" ? output : output?.text || "";
        if (strictFacts && output && typeof output === "object") requiresFactReview = true;
        const reviewedText = strictFacts && typeof output?.reviewedText === "string" ? output.reviewedText : null;
        const isReviewed = reviewedText !== null && (!shouldAppendLengthRepair || lastReviewed);
        const sanitizeOptions = { bannedTerms, forbiddenTerms, requiredTerms, stripExpandedGradeLabels };
        let text = shouldAppendLengthRepair
            ? appendNewSentences(lastText, reviewedText ?? rawText, validationOptions, sanitizeOptions, isReviewed)
            : finalizeGeneratedText(rawText, targetChars, maxTargetBytes, mode, sanitizeOptions);
        if (mode === "letter") {
            text = finalizeGeneratedText(
                repairLetterText(text, letterRepairOptions),
                targetChars,
                maxTargetBytes,
                mode,
                { bannedTerms, requiredTerms },
            );
        }
        let candidate = { ...await cleanRecordCandidate(text, validationOptions, checkRepetition), reviewed: isReviewed };
        const normalizedBytes = isReviewed ? rememberReviewed(candidate) : 0;
        let originalBytes = 0;
        if (isReviewed && !shouldAppendLengthRepair && reviewedText !== text) {
            const original = { ...await cleanRecordCandidate(reviewedText, validationOptions, checkRepetition), reviewed: true };
            originalBytes = rememberReviewed(original);
            if (originalBytes > normalizedBytes) candidate = original;
        }
        if (requiresFactReview && !isReviewed) {
            const issues = [...candidate.validation.issues];
            addIssue(issues, "fact_review_unavailable");
            candidate.validation = { ok: false, issues };
        }
        const { validation, removedRepetition } = candidate;
        text = candidate.text;
        console.info(`[생성 검증] 시도=${attempt + 1} 원문=${getUtf8ByteLength(rawText)}byte 최종=${getUtf8ByteLength(text)}byte 검증=${validation.ok ? "통과" : "재시도"} 문제=${validation.issues.map((issue) => issue.code).join(",") || "없음"}`);
        if (requiresFactReview) {
            console.info(`[사실 후보] 시도=${attempt + 1} 정리한원문=${originalBytes}byte 정리한본문=${normalizedBytes}byte 최장=${getUtf8ByteLength(longestReviewed?.text)}byte`);
        }
        if (hasOnlyNonBlockingGenerationIssues(validation.issues, mode)
            && (!lengthOnlyBest || getUtf8ByteLength(text) > getUtf8ByteLength(lengthOnlyBest.text))) {
            lengthOnlyBest = candidate;
        }
        if (preferBestCandidateOnFailure && isBetterGeneratedCandidate(candidate, bestCandidate, minTargetBytes, mode)) {
            bestCandidate = candidate;
        }

        if (validation.ok) {
            if (longestReviewed) return getReviewedResult(longestReviewed, attempt + 1);
            return {
                text,
                attempts: attempt + 1,
                repaired: attempt > 0,
                validation,
            };
        }

        if (removedRepetition && attempt === maxRepairAttempts && !acceptLengthOnlyResult
            && hasOnlyNonBlockingGenerationIssues(validation.issues, mode)) {
            if (longestReviewed) return getReviewedResult(longestReviewed, attempt + 1);
            // 마지막 시도에서 지워 짧아졌으면, 앞에서 얻은 길이 미달뿐인 더 긴 결과와 비교해 긴 쪽을 쓴다.
            const best = lengthOnlyBest && getUtf8ByteLength(lengthOnlyBest.text) > getUtf8ByteLength(text) ? lengthOnlyBest : candidate;
            return {
                text: best.text,
                attempts: attempt + 1,
                repaired: attempt > 0,
                validation: best.validation,
                acceptedWithLengthWarning: true,
            };
        }

        if (acceptLengthOnlyResult && hasOnlyNonBlockingGenerationIssues(validation.issues, mode)) {
            if (longestReviewed) return getReviewedResult(longestReviewed, attempt + 1);
            return {
                text,
                attempts: attempt + 1,
                repaired: attempt > 0,
                validation,
                acceptedWithLengthWarning: true,
            };
        }

        const nextCandidate = longestReviewed ?? (shouldAppendLengthRepair ? bestCandidate ?? candidate : candidate);
        lastText = nextCandidate.text;
        lastValidation = nextCandidate.validation;
        lastReviewed = nextCandidate.reviewed;
        if (attempt === maxRepairAttempts) break;
        let missingLayers;
        if (strictFacts && mode === "record" && preserveTextOnLengthRepair && hasOnlyLengthShortfall(lastValidation.issues)) {
            if (lastLayerCheck?.text !== lastText) {
                const sourceFacts = redactForbiddenTerms(lengthRepairFacts, privateTerms).trim();
                lastLayerCheck = { text: lastText, missingLayers: await checkMissingLayers(lastText, sourceFacts, checkRepetition) };
            }
            missingLayers = lastLayerCheck.missingLayers;
            console.info(`[층 확인] 빠진층=${missingLayers?.length ?? "확인 실패"}`);
            if (!missingLayers?.length) return getReviewedResult(nextCandidate, attempt + 1);
        }
        nextPrompt = buildRepairPrompt({
            text: lastText,
            issues: lastValidation.issues,
            sourcePrompt: prompt,
            lengthRepairFacts,
            missingLayers,
            maxTargetBytes,
            minTargetBytes,
            minTargetChars: effectiveMinTargetChars,
            targetChars,
            mode,
            forbiddenTerms,
            requiredTerms,
            requiredContentGroups,
            bannedTerms,
            activityToneRules,
            preserveTextOnLengthRepair,
            requiredAdviceDomains,
            strictFacts,
            privateTerms,
        });
    }

    if (longestReviewed) return getReviewedResult(longestReviewed, maxRepairAttempts + 1);
    if (requiresFactReview) throw new Error("사실 대조와 검증을 통과한 본문을 만들지 못했습니다. 입력 내용을 확인해 주세요.");

    const sanitized = finalizeGeneratedText(
        repairLetterText(
            sanitizeByRules(lastText, { forbiddenTerms, mode }),
            letterRepairOptions,
        ),
        targetChars,
        maxTargetBytes,
        mode,
        { bannedTerms, forbiddenTerms, requiredTerms },
    );
    const validation = validateGeneratedText(sanitized, validationOptions);

    if (validation.ok) {
        return {
            text: sanitized,
            attempts: maxRepairAttempts + 1,
            repaired: maxRepairAttempts > 0,
            validation,
        };
    }

    if (acceptLengthOnlyResult && hasOnlyNonBlockingGenerationIssues(validation.issues, mode)) {
        return {
            text: sanitized,
            attempts: maxRepairAttempts + 1,
            repaired: maxRepairAttempts > 0,
            validation,
            acceptedWithLengthWarning: true,
        };
    }

    const sanitizedCandidate = { text: sanitized, validation };
    if (preferBestCandidateOnFailure && isBetterGeneratedCandidate(sanitizedCandidate, bestCandidate, minTargetBytes, mode)) {
        bestCandidate = sanitizedCandidate;
    }
    const fallbackText = bestCandidate?.text || sanitized;
    const fallbackValidation = bestCandidate?.validation || validation;

    if (fallbackText) {
        return {
            text: fallbackText,
            attempts: maxRepairAttempts + 1,
            repaired: maxRepairAttempts > 0,
            validation: fallbackValidation,
            acceptedWithValidationWarning: true,
        };
    }

    const issueText = fallbackValidation.issues
        .map((issue) => `${issue.message}${issue.detail ? `(${issue.detail})` : ""}`)
        .join(", ");
    const error = new Error(`내부 검증 실패: ${issueText || "규칙 미충족"}`);
    error.validation = fallbackValidation;
    error.text = fallbackText;
    error.attempts = maxRepairAttempts + 1;
    throw error;
}
