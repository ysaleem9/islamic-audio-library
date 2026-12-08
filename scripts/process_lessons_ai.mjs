import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const SCRATCH_DIR =
  "C:\\Users\\MOI\\.gemini\\antigravity\\brain\\2db96cbd-d58a-4c05-863b-fa37fc302db2\\scratch";
const WORK_DIR = path.join(SCRATCH_DIR, "ai_pdf_work");
const LOCAL_DB_PATH = path.join(process.cwd(), "data", "db.json");
const LOGO_PATH = path.join(process.cwd(), "public", "images", "logo-official.png");
const R2_BUCKET = "msfatimawebsite";
const R2_PUBLIC_URL = "https://audio.fatimahijazi.com";
const D1_DB_NAME = "fatima-audio-db";
const WRANGLER_JS =
  "C:\\Users\\MOI\\AppData\\Local\\npm-cache\\_npx\\32026684e21afda6\\node_modules\\wrangler\\bin\\wrangler.js";

const EDGE_CANDIDATES = [
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
];

function loadEnvLocal() {
  const envPath = path.join(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) {
      process.env[m[1]] = m[2].replace(/^["']|["']$/g, "").trim();
    }
  }
}

function getArg(prefix, fallback = "") {
  const found = process.argv.find((a) => a.startsWith(prefix));
  return found ? found.slice(prefix.length) : fallback;
}

function findBrowserBin() {
  for (const p of EDGE_CANDIDATES) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error("Could not find msedge.exe or chrome.exe for PDF rendering.");
}

async function runWrangler(args, timeoutMs = 180000) {
  return execFileAsync(process.execPath, [WRANGLER_JS, ...args], {
    timeout: timeoutMs,
    maxBuffer: 10 * 1024 * 1024,
    shell: false,
  });
}

function escapeHtml(s) {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatTranscriptParagraphs(text) {
  return String(text || "")
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => {
      if (p.startsWith("### ") || p.startsWith("## ")) {
        return `<h3>${escapeHtml(p.replace(/^#{2,3}\s+/, ""))}</h3>`;
      }
      return `<p>${escapeHtml(p).replace(/\n/g, "<br/>")}</p>`;
    })
    .join("\n");
}

function buildPdfHtml({ lang, title, seriesTitle, summary, themes, takeaways, transcript, logoDataUri }) {
  const isAr = lang === "ar";
  const dir = isAr ? "rtl" : "ltr";
  const fontFamily = isAr ? "'Tajawal', 'Segoe UI', Tahoma, Arial, sans-serif" : "'Segoe UI', Georgia, Arial, sans-serif";
  const headingFont = isAr ? "'Amiri', 'Tajawal', Georgia, serif" : "Georgia, 'Segoe UI', serif";

  return `<!DOCTYPE html>
<html lang="${lang}" dir="${dir}">
<head>
<meta charset="utf-8" />
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Amiri:wght@400;700&family=Tajawal:wght@400;500;700&display=swap" />
<style>
  @page { size: A4; margin: 18mm 16mm 18mm 16mm; }
  body {
    font-family: ${fontFamily};
    color: #2B1626;
    line-height: 1.9;
    font-size: 13.5px;
    margin: 0;
    direction: ${dir};
  }
  .header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    padding: 18px 20px;
    border-radius: 16px;
    background: linear-gradient(135deg, #FAF3F6 0%, #FFFFFF 60%, #F2F8F4 100%);
    border: 1.5px solid #EBC6DD;
    margin-bottom: 20px;
  }
  .header-text { flex: 1; }
  .brand { font-size: 11px; font-weight: 700; color: #8E3A7A; margin-bottom: 4px; }
  .title { font-family: ${headingFont}; font-size: 23px; font-weight: 700; color: #2B1626; margin: 0 0 6px; line-height: 1.4; }
  .meta { font-size: 11.5px; color: #5C3D55; }
  .logo { width: 72px; height: 72px; object-fit: contain; border-radius: 12px; }
  .card {
    border: 1px solid #EAD5E1;
    border-radius: 14px;
    padding: 14px 18px;
    margin-bottom: 16px;
    background: #FFFFFF;
    page-break-inside: avoid;
  }
  .card.sage { background: #F7FBF8; border-color: #C8DFCF; }
  .card h2 {
    font-family: ${headingFont};
    font-size: 16px;
    color: #8E3A7A;
    margin: 0 0 8px;
    border-bottom: 1px solid #F0DCE8;
    padding-bottom: 6px;
  }
  .card.sage h2 { color: #2E5741; border-bottom-color: #DCECE2; }
  ul { margin: 0; padding-${isAr ? "right" : "left"}: 20px; }
  li { margin-bottom: 6px; }
  .transcript h2 {
    font-family: ${headingFont};
    font-size: 18px;
    color: #8E3A7A;
    margin: 22px 0 10px;
    padding-bottom: 6px;
    border-bottom: 2px solid #EBC6DD;
  }
  .transcript h3 {
    font-family: ${headingFont};
    font-size: 15px;
    color: #2E5741;
    margin: 16px 0 6px;
  }
  .transcript p { margin: 0 0 11px; text-align: justify; }
  .footer {
    margin-top: 24px;
    padding-top: 10px;
    border-top: 1px solid #EAD5E1;
    text-align: center;
    font-size: 10.5px;
    color: #6E4E65;
  }
</style>
</head>
<body>
  <div class="header">
    <div class="header-text">
      <div class="brand">${isAr ? "منصة الأستاذة فاطمة حجازي — أنزله بعلمه" : "Ustadha Fatima Hijazi — Anzalahu Bi-Ilmihi Platform"}</div>
      <h1 class="title">${escapeHtml(title)}</h1>
      <div class="meta">${seriesTitle ? escapeHtml(seriesTitle) + " • " : ""}www.fatimahijazi.com</div>
    </div>
    ${logoDataUri ? `<img class="logo" src="${logoDataUri}" alt="Logo" />` : ""}
  </div>

  <div class="card">
    <h2>${isAr ? "ملخص الدرس" : "Lesson Summary"}</h2>
    <p style="margin:0;text-align:justify;">${escapeHtml(summary)}</p>
  </div>

  <div class="card">
    <h2>${isAr ? "المحاور التي يناقشها الدرس" : "Key Topics Discussed"}</h2>
    <ul>
      ${(themes || []).map((t) => `<li>${escapeHtml(t)}</li>`).join("\n")}
    </ul>
  </div>

  <div class="card sage">
    <h2>${isAr ? "الدروس المستفادة والفوائد الإيمانية" : "Key Takeaways & Practical Reflections"}</h2>
    <ul>
      ${(takeaways || []).map((t) => `<li>${escapeHtml(t)}</li>`).join("\n")}
    </ul>
  </div>

  <div class="transcript">
    <h2>${isAr ? "التفريغ الكامل للدرس بالعربية الفصحى" : "Complete English Transcript"}</h2>
    ${formatTranscriptParagraphs(transcript)}
  </div>

  <div class="footer">
    ${isAr ? "جُعل هذا العمل وقفاً خالصاً لوجه الله تعالى ونفعاً لعموم المسلمين — منصة الأستاذة فاطمة حجازي (www.fatimahijazi.com)" : "Dedicated purely for the sake of Allah for the benefit of Muslims — Ustadha Fatima Hijazi (www.fatimahijazi.com)"}
  </div>
</body>
</html>`;
}

async function renderHtmlToPdf(browserBin, htmlContent, outPdfPath) {
  const tmpHtml = outPdfPath.replace(/\.pdf$/i, ".html");
  fs.writeFileSync(tmpHtml, htmlContent, "utf8");
  const fileUrl = `file:///${tmpHtml.replace(/\\/g, "/")}`;
  await execFileAsync(
    browserBin,
    [
      "--headless=new",
      "--disable-gpu",
      "--no-sandbox",
      "--no-pdf-header-footer",
      `--print-to-pdf=${outPdfPath}`,
      fileUrl,
    ],
    { timeout: 60000 }
  );
  if (!fs.existsSync(outPdfPath)) {
    throw new Error(`Failed to render PDF: ${outPdfPath}`);
  }
}

async function uploadAudioToGemini(apiKey, audioBuffer, displayName) {
  const startRes = await fetch(
    `https://generativelanguage.googleapis.com/upload/v1beta/files?key=${encodeURIComponent(apiKey)}`,
    {
      method: "POST",
      headers: {
        "X-Goog-Upload-Protocol": "resumable",
        "X-Goog-Upload-Command": "start",
        "X-Goog-Upload-Header-Content-Length": String(audioBuffer.length),
        "X-Goog-Upload-Header-Content-Type": "audio/mpeg",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ file: { display_name: displayName } }),
    }
  );
  if (!startRes.ok) {
    throw new Error(`Gemini file upload start failed (${startRes.status}): ${await startRes.text()}`);
  }
  const uploadUrl = startRes.headers.get("x-goog-upload-url");
  const finishRes = await fetch(uploadUrl, {
    method: "POST",
    headers: {
      "Content-Length": String(audioBuffer.length),
      "X-Goog-Upload-Offset": "0",
      "X-Goog-Upload-Command": "upload, finalize",
    },
    body: audioBuffer,
  });
  if (!finishRes.ok) {
    throw new Error(`Gemini file upload failed (${finishRes.status}): ${await finishRes.text()}`);
  }
  const meta = await finishRes.json();
  const fileUri = meta.file?.uri;
  const fileName = meta.file?.name;
  // Wait for ACTIVE state if needed
  for (let i = 0; i < 30; i++) {
    const check = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/${fileName}?key=${encodeURIComponent(apiKey)}`
    );
    const st = await check.json();
    if (st.state === "ACTIVE") break;
    if (st.state === "FAILED") throw new Error("Gemini file processing failed");
    await new Promise((r) => setTimeout(r, 2000));
  }
  return { fileUri, fileName };
}

async function deleteGeminiFile(apiKey, fileName) {
  try {
    await fetch(
      `https://generativelanguage.googleapis.com/v1beta/${fileName}?key=${encodeURIComponent(apiKey)}`,
      { method: "DELETE" }
    );
  } catch {
    // ignore cleanup errors
  }
}

const AI_MODEL = "gemini-3.5-flash";

async function fetchWithRetry(url, options, label) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, options);
      if (res.status === 429) {
        const err = new Error("RATE_LIMIT_429");
        err.isRateLimit = true;
        throw err;
      }
      if (res.status === 503 || res.status === 500 || res.status === 502) {
        if (attempt < 3) {
          console.log(`  ${label} temporary HTTP ${res.status}, retrying in ${attempt * 20}s...`);
          await new Promise((r) => setTimeout(r, attempt * 20000));
          continue;
        }
      }
      return res;
    } catch (err) {
      if (err?.isRateLimit) throw err;
      if (attempt < 3) {
        console.log(`  ${label} network error (${err?.message || err}), retrying in ${attempt * 15}s...`);
        await new Promise((r) => setTimeout(r, attempt * 15000));
        continue;
      }
      throw err;
    }
  }
  throw new Error(`${label} failed after 3 attempts`);
}

async function generateLessonContentWithGemini(apiKey, fileUri, lessonTitle, seriesTitle) {
  // PASS 1: Accurate audio-to-text transcription using full gemini-3.5-flash
  const transcribePrompt = `استمع بدقة وعناية إلى هذا الدرس الصوتي بالكامل للأستاذة فاطمة حجازي بعنوان: «${lessonTitle}»${seriesTitle ? ` (ضمن سلسلة: ${seriesTitle})` : ""}.
قم بتفريغ محتوى الدرس بالكامل باللغة العربية بدقة عالية وأمانة علمية دون اختصار الأفكار أو تخطي الآيات القرآنية التي تذكرها المحاضرة.`;

  const p1Res = await fetchWithRetry(
    `https://generativelanguage.googleapis.com/v1beta/models/${AI_MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [
          {
            role: "user",
            parts: [
              { file_data: { mime_type: "audio/mpeg", file_uri: fileUri } },
              { text: transcribePrompt },
            ],
          },
        ],
        generationConfig: { temperature: 0.1, maxOutputTokens: 32768 },
      }),
    },
    "Pass 1"
  );
  if (!p1Res.ok) {
    throw new Error(`Gemini Pass 1 failed (${p1Res.status}): ${await p1Res.text()}`);
  }
  const p1Data = await p1Res.json();
  const rawTranscript = p1Data.candidates?.[0]?.content?.parts?.[0]?.text || "";
  if (!rawTranscript.trim()) {
    throw new Error("Pass 1 returned empty transcript");
  }

  // PASS 2A: Strict Quranic verse proofreader + Arabic Fusha editor (separate call so long lessons never truncate!)
  const arPrompt = `أنت مدقق لغوي وشرعي صارم متخصص في تحرير دروس تفسير القرآن الكريم باللغة العربية الفصحى الراقية.
فيما يلي تفريغ أولي لدرس الأستاذة فاطمة حجازي بعنوان: «${lessonTitle}»${seriesTitle ? ` (ضمن سلسلة: ${seriesTitle})` : ""}.

التعليمات الصارمة (يجب الالتزام بها بنسبة 100%):
1. **ضبط الآيات القرآنية (أهم شرط):** راجع كل آية قرآنية حرفاً بحرف وفق المصحف الشريف برواية حفص عن عاصم. يُمنع منعاً باتاً أي خطأ إملائي أو تحريف في أي كلمة قرآنية، ويُمنع دمج آيتين مختلفتين داخل قوس واحد. ضع كل آية مضبوطة بين قوسين مزهرين ﴿...﴾ متبوعة باسم السورة ورقم الآية مثل [المائدة: 3] أو [البقرة: 281].
2. **اللغة العربية الفصحى 100%:** حوّل جميع الكلمات والعبارات العامية (مثل: ليش، عشان، هلا، شو، ايش، بدك، بتقول، اللي، رح، في ناس...) واحذف التأتأة والتكرار الكلامي، وصُغ النص بعربية فصحى أدبية رصينة وسلسة تحافظ على روح الدرس ومعانيه كاملة.
3. **الهيكلة:** قسّم التفريغ بعناوين فرعية واضحة تبدأ بـ ### وفقرات مترابطة.

التفريغ الأولي للدرس:
---
${rawTranscript}
---`;

  const arSchema = {
    type: "OBJECT",
    properties: {
      summaryAr: { type: "STRING" },
      themesAr: { type: "ARRAY", items: { type: "STRING" } },
      takeawaysAr: { type: "ARRAY", items: { type: "STRING" } },
      transcriptAr: { type: "STRING" },
    },
    required: ["summaryAr", "themesAr", "takeawaysAr", "transcriptAr"],
  };

  let arJson = null;
  for (let attempt = 1; attempt <= 2; attempt++) {
    const res = await fetchWithRetry(
      `https://generativelanguage.googleapis.com/v1beta/models/${AI_MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: arPrompt }] }],
          generationConfig: {
            responseMimeType: "application/json",
            responseSchema: arSchema,
            temperature: 0.15,
            maxOutputTokens: 65536,
          },
        }),
      },
      "Pass 2A (Arabic)"
    );
    if (!res.ok) {
      throw new Error(`Gemini Pass 2A failed (${res.status}): ${await res.text()}`);
    }
    const data = await res.json();
    const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text || "";
    try {
      arJson = JSON.parse(rawText);
      break;
    } catch (parseErr) {
      if (attempt === 2) throw parseErr;
    }
  }

  // PASS 2B: Faithful English translation from the proofread Arabic Fusha
  const enPrompt = `You are a scholarly Islamic translator. Translate the following proofread Modern Standard Arabic Quranic reflection lesson by Ustadha Fatima Hijazi (Title: "${lessonTitle}"${seriesTitle ? `, Series: "${seriesTitle}"` : ""}) into eloquent, reverent, faithful English. Keep ### subheadings and clear paragraphs, and render Quranic verses accurately with Surah:Ayah references.

Arabic Summary:
${arJson.summaryAr}

Arabic Themes:
${(arJson.themesAr || []).map((t, i) => `${i + 1}. ${t}`).join("\n")}

Arabic Takeaways:
${(arJson.takeawaysAr || []).map((t, i) => `${i + 1}. ${t}`).join("\n")}

Arabic Proofread Transcript:
---
${arJson.transcriptAr}
---`;

  const enSchema = {
    type: "OBJECT",
    properties: {
      titleEn: { type: "STRING" },
      summaryEn: { type: "STRING" },
      themesEn: { type: "ARRAY", items: { type: "STRING" } },
      takeawaysEn: { type: "ARRAY", items: { type: "STRING" } },
      transcriptEn: { type: "STRING" },
    },
    required: ["titleEn", "summaryEn", "themesEn", "takeawaysEn", "transcriptEn"],
  };

  let enJson = null;
  for (let attempt = 1; attempt <= 2; attempt++) {
    const res = await fetchWithRetry(
      `https://generativelanguage.googleapis.com/v1beta/models/${AI_MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: enPrompt }] }],
          generationConfig: {
            responseMimeType: "application/json",
            responseSchema: enSchema,
            temperature: 0.15,
            maxOutputTokens: 65536,
          },
        }),
      },
      "Pass 2B (English)"
    );
    if (!res.ok) {
      throw new Error(`Gemini Pass 2B failed (${res.status}): ${await res.text()}`);
    }
    const data = await res.json();
    const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text || "";
    try {
      enJson = JSON.parse(rawText);
      break;
    } catch (parseErr) {
      if (attempt === 2) throw parseErr;
    }
  }

  return { ...arJson, ...enJson };
}

function sqlStr(val) {
  if (val === null || val === undefined) return "NULL";
  return `'${String(val).replace(/'/g, "''")}'`;
}

async function ensureD1AiColumns() {
  for (const col of [
    "pdf_ar_url TEXT",
    "pdf_en_url TEXT",
    "summary_ar TEXT",
    "themes_ar TEXT DEFAULT '[]'",
    "takeaways_ar TEXT DEFAULT '[]'",
    "summary_en TEXT",
    "themes_en TEXT DEFAULT '[]'",
    "takeaways_en TEXT DEFAULT '[]'",
  ]) {
    try {
      await runWrangler(
        ["d1", "execute", D1_DB_NAME, "--remote", "--command", `ALTER TABLE lessons ADD COLUMN ${col}`],
        60000
      );
    } catch {
      // Already exists
    }
  }
}

async function main() {
  loadEnvLocal();
  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey) {
    console.error("Missing GEMINI_API_KEY in .env.local or environment.");
    process.exit(1);
  }

  const limit = Math.max(1, Number(getArg("--limit=", "3")));
  const onlyLessonId = getArg("--lesson=", "");
  const onlySeriesId = getArg("--series=", "");
  const browserBin = findBrowserBin();
  fs.mkdirSync(WORK_DIR, { recursive: true });

  const logoDataUri = fs.existsSync(LOGO_PATH)
    ? `data:image/png;base64,${fs.readFileSync(LOGO_PATH).toString("base64")}`
    : "";

  const db = JSON.parse(fs.readFileSync(LOCAL_DB_PATH, "utf8"));
  const seriesById = new Map(db.series.map((s) => [s.id, s]));

  let targets = db.lessons.filter((l) => !l.pdfArUrl || !l.pdfEnUrl);
  if (onlyLessonId) {
    targets = db.lessons.filter((l) => l.id === onlyLessonId);
  } else if (onlySeriesId) {
    targets = targets.filter((l) => l.seriesId === onlySeriesId);
  }
  targets = targets.slice(0, limit);

  if (targets.length === 0) {
    console.log("All matching lessons already have AR & EN PDFs!");
    return;
  }

  await ensureD1AiColumns();
  console.log(`Processing ${targets.length} lesson(s) with ${AI_MODEL} (2-pass Quran-safe pipeline)...`);

  let processed = 0;
  for (const lesson of targets) {
    const seriesTitle = lesson.seriesId ? seriesById.get(lesson.seriesId)?.title || "" : "";
    console.log(`\n[${processed + 1}/${targets.length}] ${lesson.title} (${lesson.id})`);

    // 1. Download MP3
    const audioRes = await fetch(lesson.audioUrl);
    if (!audioRes.ok) {
      console.error(`  Failed to fetch audio: ${audioRes.status}`);
      continue;
    }
    const audioBuf = Buffer.from(await audioRes.arrayBuffer());
    console.log(`  Downloaded audio (${(audioBuf.length / 1024 / 1024).toFixed(1)} MB)`);

    // 2. Upload to Gemini Files API & generate structured Arabic + English content
    let uploaded;
    try {
      uploaded = await uploadAudioToGemini(apiKey, audioBuf, `${lesson.id}.mp3`);
      const ai = await generateLessonContentWithGemini(
        apiKey,
        uploaded.fileUri,
        lesson.title,
        seriesTitle
      );

      // 3. Render AR & EN PDFs via headless Edge/Chrome
      const arPdfPath = path.join(WORK_DIR, `${lesson.id}-ar.pdf`);
      const enPdfPath = path.join(WORK_DIR, `${lesson.id}-en.pdf`);
      const arHtml = buildPdfHtml({
        lang: "ar",
        title: lesson.title,
        seriesTitle,
        summary: ai.summaryAr,
        themes: ai.themesAr,
        takeaways: ai.takeawaysAr,
        transcript: ai.transcriptAr,
        logoDataUri,
      });
      const enHtml = buildPdfHtml({
        lang: "en",
        title: ai.titleEn || lesson.title,
        seriesTitle,
        summary: ai.summaryEn,
        themes: ai.themesEn,
        takeaways: ai.takeawaysEn,
        transcript: ai.transcriptEn,
        logoDataUri,
      });
      await renderHtmlToPdf(browserBin, arHtml, arPdfPath);
      await renderHtmlToPdf(browserBin, enHtml, enPdfPath);

      // 4. Upload both PDFs to Cloudflare R2
      const arKey = `library/lesson-pdfs/${lesson.id}-ar.pdf`;
      const enKey = `library/lesson-pdfs/${lesson.id}-en.pdf`;
      await runWrangler([
        "r2", "object", "put", `${R2_BUCKET}/${arKey}`,
        "--file", arPdfPath, "--content-type", "application/pdf", "--remote",
      ]);
      await runWrangler([
        "r2", "object", "put", `${R2_BUCKET}/${enKey}`,
        "--file", enPdfPath, "--content-type", "application/pdf", "--remote",
      ]);

      const pdfArUrl = `${R2_PUBLIC_URL}/${arKey}`;
      const pdfEnUrl = `${R2_PUBLIC_URL}/${enKey}`;

      // 5. Update local data/db.json & Cloudflare D1
      lesson.pdfArUrl = pdfArUrl;
      lesson.pdfEnUrl = pdfEnUrl;
      lesson.summaryAr = ai.summaryAr || "";
      lesson.themesAr = Array.isArray(ai.themesAr) ? ai.themesAr : [];
      lesson.takeawaysAr = Array.isArray(ai.takeawaysAr) ? ai.takeawaysAr : [];
      lesson.summaryEn = ai.summaryEn || "";
      lesson.themesEn = Array.isArray(ai.themesEn) ? ai.themesEn : [];
      lesson.takeawaysEn = Array.isArray(ai.takeawaysEn) ? ai.takeawaysEn : [];

      fs.writeFileSync(LOCAL_DB_PATH, JSON.stringify(db, null, 2), "utf8");

      const updateSql = `UPDATE lessons SET pdf_ar_url = ${sqlStr(pdfArUrl)}, pdf_en_url = ${sqlStr(pdfEnUrl)}, summary_ar = ${sqlStr(lesson.summaryAr)}, themes_ar = ${sqlStr(JSON.stringify(lesson.themesAr))}, takeaways_ar = ${sqlStr(JSON.stringify(lesson.takeawaysAr))}, summary_en = ${sqlStr(lesson.summaryEn)}, themes_en = ${sqlStr(JSON.stringify(lesson.themesEn))}, takeaways_en = ${sqlStr(JSON.stringify(lesson.takeawaysEn))} WHERE id = ${sqlStr(lesson.id)};`;
      const sqlFile = path.join(WORK_DIR, `update_${lesson.id}.sql`);
      fs.writeFileSync(sqlFile, updateSql, "utf8");
      await runWrangler(["d1", "execute", D1_DB_NAME, "--remote", "--file", sqlFile], 60000);

      processed += 1;
      console.log(`  DONE! AR PDF: ${pdfArUrl}`);
      console.log(`        EN PDF: ${pdfEnUrl}`);
      // Polite pause to stay comfortably within Free Tier RPM limits
      await new Promise((r) => setTimeout(r, 8000));
    } catch (err) {
      if (err?.isRateLimit) {
        console.log("Reached Gemini API daily/minute rate limit (429). Stopping cleanly — re-run tomorrow to resume!");
        break;
      }
      console.error(`  Error processing ${lesson.id}:`, err?.message || err);
    } finally {
      if (uploaded?.fileName) {
        await deleteGeminiFile(apiKey, uploaded.fileName);
      }
    }
  }

  console.log(`\nFinished! Processed ${processed} lesson(s).`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
