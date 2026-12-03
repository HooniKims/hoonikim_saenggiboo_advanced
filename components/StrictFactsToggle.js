"use client";

// 기본은 설정한 분량을 채우도록 활동 장면을 보완해 쓰고,
// 체크하면 입력한 활동 내용에 있는 사실과 그 사실에서 드러나는 태도·의미만으로 작성한다.
const mutedText = { color: "#4b5563", fontSize: "0.8rem", fontWeight: 400 };

export default function StrictFactsToggle({ checked, onChange }) {
    return (
        <div
            style={{
                padding: "12px",
                border: "1px solid #bbf7d0",
                borderRadius: "8px",
                backgroundColor: "#f0fdf4",
                lineHeight: 1.5,
                wordBreak: "keep-all",
            }}
        >
            <label className="form-label" style={{ display: "flex", alignItems: "flex-start", gap: "10px", cursor: "pointer", margin: 0 }}>
                <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) => onChange(e.target.checked)}
                    style={{ marginTop: "3px", flexShrink: 0 }}
                />
                <span>
                    <strong>입력한 활동 내용만으로 작성</strong>
                    <br />
                    <span style={mutedText}>
                        {checked
                            ? "입력하지 않은 활동이나 장면은 지어내지 않습니다."
                            : "지금은 설정한 분량을 채우도록 활동 장면을 보완해 씁니다. 지어낸 내용 없이 쓰려면 체크하세요."}
                    </span>
                </span>
            </label>

            {checked && (
                <div
                    style={{
                        marginTop: "10px",
                        padding: "10px 12px",
                        borderRadius: "6px",
                        backgroundColor: "#ffffff",
                        border: "1px solid #d1fae5",
                        fontSize: "0.8rem",
                        color: "#1f2937",
                    }}
                >
                    <p style={{ margin: "0 0 6px", fontWeight: 700 }}>이렇게 씁니다</p>
                    <p style={{ margin: "0 0 6px" }}>
                        키워드마다 <strong>① 한 일</strong>, <strong>② 그 모습에서 보이는 태도</strong>, <strong>③ 의미와 성장 가능성</strong>을 문장으로 풀어 씁니다.
                    </p>
                    <p style={{ margin: "0 0 2px", color: "#4b5563" }}>예: 「친구 고민을 끝까지 들어 줌」을 입력하면</p>
                    <p style={{ margin: "0 0 8px", padding: "6px 8px", backgroundColor: "#f9fafb", borderRadius: "4px" }}>
                        친구의 고민을 끝까지 들어 주며 상대의 마음을 헤아리는 배려심을 보임. 이러한 태도는 학급 안에서 서로 믿고 의지하는 관계의 바탕이 됨.
                    </p>
                    <p style={{ margin: "0 0 4px" }}>
                        입력에 없는 활동, 방법, 결과, 숫자는 쓰지 않습니다. 그래서 키워드가 두세 개뿐이면 설정한 분량보다 짧게 나올 수 있습니다.
                    </p>
                    <p style={{ margin: 0 }}>
                        더 길게 받고 싶다면 한 일을 한두 개 더 적거나, 체크를 풀어 분량을 채우게 하세요. 어느 쪽이든 결과를 읽고 사실과 다른 곳은 고쳐 주세요.
                    </p>
                </div>
            )}
        </div>
    );
}
