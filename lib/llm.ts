interface LlmMismatchResponse {
  mismatch?: boolean;
  reasons?: string[];
}

export async function optionalLlmRuleReasons(kalshiRules: string, polymarketRules: string): Promise<string[]> {
  const apiKey = process.env.LLM_API_KEY;
  if (!apiKey) return [];
  const baseUrl = (process.env.LLM_BASE_URL || "https://api.openai.com/v1").replace(/\/$/, "");
  const model = process.env.LLM_MODEL || "gpt-4o-mini";
  try {
    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${apiKey}`,
        "content-type": "application/json"
      },
      body: JSON.stringify({
        model,
        temperature: 0,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content:
              "Compare two prediction-market rulebooks. Return only JSON with keys mismatch (boolean) and reasons (string array). Report only material differences in outcome definition, deadline, underlying, resolution source, or settlement timing. Do not discuss trading or prices."
          },
          {
            role: "user",
            content: JSON.stringify({ kalshiRules, polymarketRules })
          }
        ]
      }),
      cache: "no-store"
    });
    if (!response.ok) return [];
    const body = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const content = body.choices?.[0]?.message?.content;
    if (!content) return [];
    const parsed = JSON.parse(content) as LlmMismatchResponse;
    if (parsed.mismatch === false) return [];
    const reasons = (parsed.reasons ?? [])
      .filter((reason): reason is string => typeof reason === "string" && reason.trim().length > 0)
      .slice(0, 5);
    if (!reasons.length && parsed.mismatch === true) {
      return ["LLM_RULE_CHECK: Model detected a material rule mismatch without supplying a specific explanation."];
    }
    return reasons.map((reason) => `LLM_RULE_CHECK: ${reason}`);
  } catch {
    return [];
  }
}
