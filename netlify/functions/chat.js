// Netlify Function: ponte segura entre o front-end e a API da OpenAI.
// A chave de API vive apenas aqui, em process.env.OPENAI_API_KEY,
// e nunca é enviada para o navegador.

const OPENAI_URL = "https://api.openai.com/v1/chat/completions";
const MODEL = "gpt-5.4-mini";

// Categorias aceitas pelo front-end (ver script.js).
const CATEGORIES = ["Roupas", "Higiene", "Documentos", "Eletrônicos", "Remédios", "Outros"];

const SYSTEM_PROMPT = `Você é o assistente do Packyer, um app que monta listas de bagagem.
Responda SEMPRE apenas com um objeto JSON válido, sem texto extra, no formato:
{"items":[{"category":"Roupas","name":"Camisetas","qty":3,"detail":"Uma por dia, com algumas peças extras."}]}
Regras:
- "category" deve ser exatamente uma destas: ${CATEGORIES.join(", ")}.
- "name" curto e claro; "qty" inteiro >= 1; "detail" uma frase prática.
- Adapte a quantidade de itens à duração, ao tipo de viagem e ao clima informado.
- Escreva em português do Brasil.
- Devolva entre 15 e 30 itens, cobrindo roupas, higiene, documentos, eletrônicos e remédios.`;

// Monta o pedido enviado ao modelo a partir dos dados da viagem.
function buildUserPrompt(trip) {
  const lines = [
    `Destino: ${trip.destination || "não informado"}`,
    `Período: ${trip.start || "?"} a ${trip.end || "?"} (${trip.days || "?"} dias)`,
    `Tipo de viagem: ${trip.type || "não informado"}`,
    `Observações: ${trip.notes || "nenhuma"}`
  ];
  if (Array.isArray(trip.weather) && trip.weather.length) {
    const weather = trip.weather
      .map((d) => `${d.date}: máx ${d.max}°, mín ${d.min}°, ${d.rain}% chuva`)
      .join("; ");
    lines.push(`Clima previsto: ${weather}`);
  }
  return lines.join("\n");
}

// Garante que os itens devolvidos pela IA têm o formato esperado pelo front-end.
function normalizeItems(rawItems) {
  if (!Array.isArray(rawItems)) return [];
  return rawItems
    .map((item) => {
      const name = String(item?.name ?? "").trim();
      if (!name) return null;
      return {
        category: CATEGORIES.includes(item?.category) ? item.category : "Outros",
        name,
        qty: Math.max(1, Math.round(Number(item?.qty)) || 1),
        detail: String(item?.detail ?? "").trim()
      };
    })
    .filter(Boolean);
}

// A IA pode devolver o JSON com cercas markdown; removemos antes de interpretar.
function parseJsonContent(content) {
  const text = String(content || "").trim().replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  return JSON.parse(text);
}

exports.handler = async (event) => {
  const headers = { "Content-Type": "application/json" };

  if (event.httpMethod !== "POST") {
    return { statusCode: 405, headers, body: JSON.stringify({ error: "Método não permitido. Use POST." }) };
  }

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return { statusCode: 500, headers, body: JSON.stringify({ error: "OPENAI_API_KEY não está configurada no ambiente da Netlify." }) };
  }

  let trip;
  try {
    trip = JSON.parse(event.body || "{}");
  } catch (error) {
    return { statusCode: 400, headers, body: JSON.stringify({ error: "Corpo da requisição inválido (esperado JSON)." }) };
  }

  try {
    const response = await fetch(OPENAI_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model: MODEL,
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: buildUserPrompt(trip) }
        ],
        temperature: 0.4
      })
    });

    if (!response.ok) {
      const detail = await response.text();
      return {
        statusCode: response.status,
        headers,
        body: JSON.stringify({ error: `A OpenAI respondeu com erro ${response.status}.`, detail: detail.slice(0, 500) })
      };
    }

    const data = await response.json();
    const content = data?.choices?.[0]?.message?.content;

    let parsed;
    try {
      parsed = parseJsonContent(content);
    } catch (error) {
      return { statusCode: 502, headers, body: JSON.stringify({ error: "Não foi possível interpretar a resposta da IA." }) };
    }

    const items = normalizeItems(parsed?.items);
    if (!items.length) {
      return { statusCode: 502, headers, body: JSON.stringify({ error: "A IA não devolveu itens válidos." }) };
    }

    return { statusCode: 200, headers, body: JSON.stringify({ items }) };
  } catch (error) {
    return {
      statusCode: 502,
      headers,
      body: JSON.stringify({ error: "Falha ao contactar a OpenAI.", detail: String(error?.message || error) })
    };
  }
};
