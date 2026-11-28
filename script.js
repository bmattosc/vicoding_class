// ===== Packyer — lógica do front-end =====

// ===== 3. Estado principal da aplicação =====
const state = {
  trip: { destination: "Lisboa, Portugal", start: "", end: "", type: "trabalho e passeio", notes: "" },
  weather: [],
  weatherLoaded: false,
  items: []
};

const $ = (id) => document.getElementById(id);
const today = new Date();
const dateISO = (date) => `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}-${String(date.getDate()).padStart(2,"0")}`;
const addDays = (date, days) => { const d = new Date(date); d.setDate(d.getDate()+days); return d; };
const formatDate = (iso) => iso ? new Date(iso+"T12:00:00").toLocaleDateString("pt-BR",{day:"2-digit",month:"long"}) : "Data não definida";
const dayName = (iso) => new Date(iso+"T12:00:00").toLocaleDateString("pt-BR",{weekday:"short"});
const tripDays = () => state.trip.start && state.trip.end ? Math.max(1, Math.round((new Date(state.trip.end+"T12:00:00")-new Date(state.trip.start+"T12:00:00"))/86400000)+1) : 3;

// ===== 4. Navegação simples entre as telas =====
function showView(name) {
  ["home","review","list"].forEach(v => $(v+"View").classList.toggle("active", v===name));
  document.querySelectorAll(".nav button[data-go]").forEach(b => b.classList.toggle("active", b.dataset.go===name || (name==="review" && b.dataset.go==="home")));
  window.scrollTo({top:0,behavior:"smooth"});
}
document.querySelectorAll(".nav button[data-go]").forEach(b => b.addEventListener("click",()=>showView(b.dataset.go)));
$("backHome").addEventListener("click",()=>showView("home"));

// ===== 5. Interpreta o texto livre e os exemplos =====
function parsePrompt(text) {
  const raw = text.trim();
  if (!raw) return null;
  const lower = raw.toLowerCase();
  const dayMatch = lower.match(/(\d+)\s*dias?/);
  const days = dayMatch ? Math.min(30,Math.max(1,Number(dayMatch[1]))) : 3;
  let destination = raw.split(",")[0].trim();
  const known = [
    ["lisboa","Lisboa, Portugal"],["gramado","Gramado, Brasil"],["rio","Rio de Janeiro, Brasil"],["salvador","Salvador, Brasil"],["são paulo","São Paulo, Brasil"],["campinas","Campinas, Brasil"]
  ];
  const match = known.find(([key])=>lower.includes(key));
  if (match) destination = match[1];
  let type = "lazer";
  if (lower.includes("trabalho") && (lower.includes("passeio") || lower.includes("lazer"))) type = "trabalho e passeio";
  else if (lower.includes("trabalho")) type = "trabalho";
  else if (lower.includes("praia")) type = "praia";
  else if (lower.includes("frio") || lower.includes("neve")) type = "frio";
  else if (lower.includes("aventura") || lower.includes("trilha")) type = "aventura";
  const start = addDays(today, 1);
  return { destination, days, type, start:dateISO(start), end:dateISO(addDays(start,days-1)) };
}

function beginTrip(text) {
  const parsed = parsePrompt(text);
  if (!parsed) { $("tripPrompt").focus(); return; }
  state.trip = {...state.trip,...parsed};
  fillReview();
  showView("review");
}
$("startButton").addEventListener("click",()=>beginTrip($("tripPrompt").value));
$("startButtonMobile").addEventListener("click",()=>beginTrip($("tripPrompt").value));
$("tripPrompt").addEventListener("keydown",e=>{if(e.key==="Enter") beginTrip(e.target.value)});
document.querySelectorAll("[data-example]").forEach(b=>b.addEventListener("click",()=>beginTrip(b.dataset.example)));

// ===== 6. Preenche a revisão e atualiza o resumo em tempo real =====
function fillReview() {
  $("reviewDestination").value = state.trip.destination;
  $("reviewStart").value = state.trip.start;
  $("reviewEnd").value = state.trip.end;
  $("reviewType").value = state.trip.type;
  $("reviewNotes").value = state.trip.notes || "";
  updateSummary();
}
function updateSummary() {
  const start = $("reviewStart").value, end = $("reviewEnd").value;
  const days = start && end ? Math.max(1,Math.round((new Date(end)-new Date(start))/86400000)+1) : 0;
  $("summaryDestination").textContent = $("reviewDestination").value || "A definir";
  $("summaryDuration").textContent = days ? `${days} ${days===1?"dia":"dias"}` : "Defina as datas";
  $("summaryType").textContent = $("reviewType").value;
}
["reviewDestination","reviewStart","reviewEnd","reviewType"].forEach(id=>$(id).addEventListener("input",updateSummary));

// ===== 7. Busca clima pela API gratuita Open-Meteo (sem chave) =====
// Se geocodificação ou previsão falhar, o restante da aplicação continua funcionando.
async function loadWeather() {
  state.weather = [];
  state.weatherLoaded = false;
  const warning = $("weatherWarning");
  warning.hidden = true;
  $("weatherStrip").innerHTML = '<div class="weather-mini">Buscando previsão…</div>';
  try {
    const place = encodeURIComponent(state.trip.destination.split(",")[0]);
    const geoResponse = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${place}&count=1&language=pt&format=json`);
    if (!geoResponse.ok) throw new Error("Falha na busca do destino");
    const geo = await geoResponse.json();
    if (!geo.results?.length) throw new Error("Destino não encontrado");
    const {latitude,longitude,timezone} = geo.results[0];
    const start = state.trip.start;
    const end = state.trip.end;
    const forecastResponse = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=${encodeURIComponent(timezone || "auto")}&start_date=${start}&end_date=${end}`);
    if (!forecastResponse.ok) throw new Error("Previsão indisponível");
    const data = await forecastResponse.json();
    state.weather = (data.daily.time || []).map((date,i)=>({
      date, max:Math.round(data.daily.temperature_2m_max[i]), min:Math.round(data.daily.temperature_2m_min[i]),
      rain:data.daily.precipitation_probability_max?.[i] ?? 0, code:data.daily.weather_code[i]
    }));
    if (!state.weather.length) throw new Error("Sem dias disponíveis na previsão");
    state.weatherLoaded = true;
  } catch (error) {
    console.warn("Clima indisponível:",error);
    state.weather = [];
    state.weatherLoaded = false;
    warning.hidden = false;
  }
  renderWeather();
}
function weatherEmoji(code) {
  if (code === 0) return "☀️";
  if ([1,2].includes(code)) return "🌤️";
  if (code === 3) return "☁️";
  if ([45,48].includes(code)) return "🌫️";
  if (code >= 51 && code <= 67) return "🌦️";
  if (code >= 71 && code <= 77) return "❄️";
  if (code >= 80 && code <= 82) return "🌧️";
  if (code >= 95) return "⛈️";
  return "☁️";
}
function renderWeather() {
  const strip = $("weatherStrip");
  if (!state.weather.length) {
    strip.innerHTML = '<div class="weather-mini"><strong>Clima não disponível</strong><span>Lista criada sem previsão.</span></div>';
    return;
  }
  strip.innerHTML = state.weather.map(d=>`<div class="weather-mini"><strong>${dayName(d.date)} · ${new Date(d.date+"T12:00:00").toLocaleDateString("pt-BR",{day:"2-digit",month:"short"})}</strong><span style="font-size:25px;margin:5px 0">${weatherEmoji(d.code)}</span><strong>${d.max}° / ${d.min}°</strong><span>${d.rain}% chance de chuva</span></div>`).join("");
}

// ===== 8. Gera a lista da mala com a IA (Netlify Function) =====
// A chamada vai para /.netlify/functions/chat, que fala com a OpenAI.
// A API key nunca passa pelo navegador: fica apenas no servidor da Netlify.
async function requestPackingList() {
  const response = await fetch("/.netlify/functions/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      destination: state.trip.destination,
      start: state.trip.start,
      end: state.trip.end,
      days: tripDays(),
      type: state.trip.type,
      notes: state.trip.notes,
      weather: state.weather.map(d => ({ date:d.date, max:d.max, min:d.min, rain:d.rain, code:d.code }))
    })
  });
  if (!response.ok) {
    let message = `Erro ${response.status} ao gerar a lista.`;
    try { const data = await response.json(); if (data?.error) message = data.error; } catch (_) {}
    throw new Error(message);
  }
  const data = await response.json();
  if (!Array.isArray(data?.items) || !data.items.length) throw new Error("A IA não devolveu itens válidos.");
  return data.items;
}

// Normaliza os itens da IA, mostra o loading e trata o erro na interface.
async function buildItemsWithAI() {
  const loading = $("aiLoading");
  const errorBox = $("aiError");
  errorBox.hidden = true;
  errorBox.textContent = "";
  loading.hidden = false;
  $("packingCategories").innerHTML = "";
  try {
    const items = await requestPackingList();
    state.items = items
      .map(item => ({
        category: categoryOrder.includes(item.category) ? item.category : "Outros",
        name: String(item.name || "").trim(),
        qty: Math.max(1, Math.round(Number(item.qty)) || 1),
        detail: String(item.detail || "").trim(),
        checked: false
      }))
      .filter(item => item.name);
    if (!state.items.length) throw new Error("A IA não devolveu itens válidos.");
    saveState();
    renderItems();
  } catch (error) {
    $("packingCategories").innerHTML = "";
    errorBox.textContent = `Não foi possível gerar sua lista: ${error.message} Tente novamente em instantes.`;
    errorBox.hidden = false;
  } finally {
    loading.hidden = true;
  }
}

// ===== 9. Renderiza categorias, marcações e progresso =====
const categoryOrder = ["Roupas","Higiene","Documentos","Eletrônicos","Remédios","Outros"];
const categoryIcons = {"Roupas":"♧","Higiene":"♙","Documentos":"▤","Eletrônicos":"▱","Remédios":"✚","Outros":"✧"};
function renderItems() {
  const root = $("packingCategories");
  root.innerHTML = "";
  categoryOrder.forEach(category=>{
    const items = state.items.filter(item=>item.category===category);
    if (!items.length) return;
    const section = document.createElement("section");
    section.className = "category-section";
    const heading = document.createElement("div");
    heading.className = "category-heading";
    heading.innerHTML = `<h3>${categoryIcons[category]} &nbsp;${category}</h3><span>${items.filter(i=>i.checked).length}/${items.length}</span>`;
    section.appendChild(heading);
    items.forEach(item=>{
      const index = state.items.indexOf(item);
      const row = document.createElement("div");
      row.className = "item-row"+(item.checked?" checked":"");
      const check = document.createElement("input");
      check.type="checkbox"; check.className="item-check"; check.checked=item.checked; check.setAttribute("aria-label",`Marcar ${item.name} como colocado`);
      check.addEventListener("change",()=>{item.checked=check.checked;saveState();renderItems();});
      const content = document.createElement("div"); content.className="item-content";
      const name = document.createElement("span"); name.className="item-name"; name.textContent=item.name;
      const detail = document.createElement("small"); detail.className="item-detail"; detail.textContent=item.detail || "";
      content.append(name,detail);
      const qty = document.createElement("span"); qty.className="item-qty"; qty.textContent=`Qtd. ${item.qty}`;
      const actions = document.createElement("div"); actions.className="item-actions";
      const edit = document.createElement("button"); edit.className="tiny-btn"; edit.textContent="✎"; edit.title="Editar item";
      edit.addEventListener("click",()=>editItem(index));
      const remove = document.createElement("button"); remove.className="tiny-btn"; remove.textContent="×"; remove.title="Remover item";
      remove.addEventListener("click",()=>{state.items.splice(index,1);saveState();renderItems();});
      actions.append(edit,remove);
      row.append(check,content,qty,actions); section.appendChild(row);
    });
    const add = document.createElement("form"); add.className="add-item";
    add.innerHTML = `<input aria-label="Novo item em ${category}" placeholder="Adicionar item em ${category}"><button class="secondary" type="submit">+ Adicionar</button>`;
    add.addEventListener("submit",e=>{
      e.preventDefault(); const input=add.querySelector("input"); const value=input.value.trim(); if(!value)return;
      state.items.push({category,name:value,qty:1,detail:"Adicionado por você.",checked:false});saveState();renderItems();
    });
    section.appendChild(add); root.appendChild(section);
  });
  const total=state.items.length, checked=state.items.filter(i=>i.checked).length;
  const percent=total?Math.round(checked/total*100):0;
  $("listProgressText").textContent=`${checked} de ${total} na mala · ${percent}%`;
  $("listProgressFill").style.width=percent+"%";
  $("doneBanner").classList.toggle("show",total>0 && checked===total);
  $("homeProgressText").textContent=`${checked} de ${total} itens`;
  $("homeProgressPercent").textContent=percent+"%";
  $("homeProgressFill").style.width=percent+"%";
}

// Edição simples de nome, quantidade e observação do item.
function editItem(index) {
  const item=state.items[index];
  const name=prompt("Nome do item:",item.name); if(name===null || !name.trim())return;
  const qty=prompt("Quantidade:",item.qty); if(qty===null)return;
  const detail=prompt("Motivo ou observação:",item.detail || ""); if(detail===null)return;
  item.name=name.trim(); item.qty=Math.max(1,Number(qty)||1); item.detail=detail.trim();
  saveState();renderItems();
}

// ===== 10. Confirma a revisão, busca o clima e gera a lista com a IA =====
$("generateButton").addEventListener("click",async()=>{
  const destination=$("reviewDestination").value.trim();
  const start=$("reviewStart").value, end=$("reviewEnd").value;
  if(!destination){alert("Informe o destino da viagem.");return;}
  if(!start || !end || end<start){alert("Confira as datas de ida e volta.");return;}
  state.trip={destination,start,end,type:$("reviewType").value,notes:$("reviewNotes").value};
  $("listTitle").textContent=`Sua mala para ${destination}`;
  $("listDateLine").textContent=`${formatDate(start)} a ${formatDate(end)} · ${tripDays()} dias · ${state.trip.type}`;
  showView("list");
  // O clima é buscado primeiro para enriquecer o pedido enviado à IA.
  await loadWeather();
  // A lista de itens passa a ser gerada pela IA (Netlify Function).
  await buildItemsWithAI();
});
$("retryWeather").addEventListener("click",loadWeather);
$("editTrip").addEventListener("click",()=>{fillReview();showView("review")});

// ===== 11. Salva a lista neste navegador =====
function saveState() {
  try { localStorage.setItem("packyer-state",JSON.stringify({trip:state.trip,items:state.items})); } catch(e) { console.warn("Não foi possível salvar",e); }
}
function restoreState() {
  try {
    const saved=JSON.parse(localStorage.getItem("packyer-state")||"null");
    if(saved?.trip && saved?.items?.length) {
      state.trip=saved.trip; state.items=saved.items;
      $("homeDestination").innerHTML=state.trip.destination.replace(", ","<br>");
      $("listTitle").textContent=`Sua mala para ${state.trip.destination}`;
      if(state.trip.start && state.trip.end) $("listDateLine").textContent=`${formatDate(state.trip.start)} a ${formatDate(state.trip.end)} · ${tripDays()} dias`;
      renderItems();
    } else {
      // Lista demonstrativa para a primeira visita, como no layout de referência.
      state.items=Array.from({length:18},(_,i)=>({category:categoryOrder[Math.min(4,Math.floor(i/4))],name:["Camisetas","Roupas íntimas","Calças","Pijama","Escova e pasta de dentes","Desodorante","Shampoo","Documento de identificação","Passagens e reservas","Cartões e dinheiro","Celular","Carregador","Fones de ouvido","Medicamentos de uso pessoal","Kit básico de primeiros socorros","Casaco leve","Calçado confortável","Protetor labial"][i],qty:1,detail:"Item da mala de demonstração.",checked:i<18}));
      // O painel inicial usa números ilustrativos até a pessoa criar sua própria viagem.
      $("homeProgressText").textContent="18 de 32 itens";
      $("homeProgressPercent").textContent="56%";
      $("homeProgressFill").style.width="56%";
    }
  } catch(e) { console.warn("Não foi possível recuperar a lista",e); }
}
restoreState();
