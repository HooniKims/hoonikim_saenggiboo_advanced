import { isUpstageModel } from "./streamFetch.js";

export async function fetchUpstageCompletion({ prompt, additionalInstructions, targetChars, model, outputType = "record", sourceFacts, strictFacts, keepTerms }) {
    const selectedModel = isUpstageModel(model)
        ? String(model).replace(/^upstage:/, "")
        : "solar-pro4";
    const response = await fetch("/api/upstage-generate", {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
        },
        body: JSON.stringify({
            prompt,
            additionalInstructions,
            targetChars,
            model: selectedModel,
            outputType,
            sourceFacts,
            strictFacts,
            keepTerms,
        }),
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
        throw new Error(data.error || `Upstage API 오류 (${response.status})`);
    }

    if (strictFacts && data.factReview) {
        const { draftBytes, reviewedBytes, method } = data.factReview;
        console.info(`[사실 대조] 초안=${draftBytes}byte 대조후=${reviewedBytes}byte 방식=${method}`);
        return { text: data.result || "", reviewedText: data.reviewedText ?? null };
    }

    return data.result || "";
}
