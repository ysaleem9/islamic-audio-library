import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const DESKTOP_ROOT =
  process.env.DESKTOP_LIBRARY_DIR ||
  "C:\\Users\\MOI\\Desktop\\موقع الداعية فاطمة حجازي- المعدل";
const SCRATCH_DIR =
  "C:\\Users\\MOI\\.gemini\\antigravity\\brain\\2db96cbd-d58a-4c05-863b-fa37fc302db2\\scratch";
const MANIFEST_PATH = path.join(SCRATCH_DIR, "sync_manifest.json");
const CONVERTED_MP3_DIR = path.join(SCRATCH_DIR, "converted_mp3");
const FFMPEG_BIN = path.join(
  SCRATCH_DIR,
  "ffmpeg_tool",
  "node_modules",
  "ffmpeg-static",
  "ffmpeg.exe"
);
const R2_BUCKET = "msfatimawebsite";
const R2_PUBLIC_URL = "https://audio.fatimahijazi.com";
const D1_DB_NAME = "fatima-audio-db";
const LOCAL_DB_PATH = path.join(process.cwd(), "data", "db.json");
const DRY_RUN = process.argv.includes("--dry-run");
const SKIP_D1 = process.argv.includes("--skip-d1");
const CONCURRENCY = 5;

const PRECONVERTED_MP4_MAP = {
  "تدبر السور/سورة يس/سورة يس 2022/00 - قرآن كريم - سورة يس ٣.mp4": path.join(
    CONVERTED_MP3_DIR,
    "yasin_3.mp3"
  ),
  "دروس منوعة/كيف أصل للسلام الداخلي.mp4": path.join(
    CONVERTED_MP3_DIR,
    "inner_peace.mp3"
  ),
};

// Official Mushaf order (1..114) normalized without hamza/ta-marbuta variations
const MUSHAF_SURAHS = [
  "الفاتحة", "البقرة", "ال عمران", "النساء", "المائدة", "الانعام", "الاعراف", "الانفال", "التوبة", "يونس",
  "هود", "يوسف", "الرعد", "ابراهيم", "الحجر", "النحل", "الاسراء", "الكهف", "مريم", "طه",
  "الانبياء", "الحج", "المؤمنون", "النور", "الفرقان", "الشعراء", "النمل", "القصص", "العنكبوت", "الروم",
  "لقمان", "السجدة", "الاحزاب", "سبا", "فاطر", "يس", "الصافات", "ص", "الزمر", "غافر",
  "فصلت", "الشورى", "الزخرف", "الدخان", "الجاثية", "الاحقاف", "محمد", "الفتح", "الحجرات", "ق",
  "الذاريات", "الطور", "النجم", "القمر", "الرحمن", "الواقعة", "الحديد", "المجادلة", "الحشر", "الممتحنة",
  "الصف", "الجمعة", "المنافقون", "التغابن", "الطلاق", "التحريم", "الملك", "القلم", "الحاقة", "المعارج",
  "نوح", "الجن", "المزمل", "المدثر", "القيامة", "الانسان", "المرسلات", "النبا", "النازعات", "عبس",
  "التكوير", "الانفطار", "المطففين", "الانشقاق", "البروج", "الطارق", "الاعلى", "الغاشية", "الفجر", "البلد",
  "الشمس", "الليل", "الضحى", "الشرح", "التين", "العلق", "القدر", "البينة", "الزلزلة", "العاديات",
  "القارعة", "التكاثر", "العصر", "الهمزة", "الفيل", "قريش", "الماعون", "الكوثر", "الكافرون", "النصر",
  "المسد", "الاخلاص", "الفلق", "الناس",
];

const ROOT_CONFIG = {
  "تدبر السور": { sortOrder: 1, category: "تفسير القرآن الكريم", coverAccent: "emerald", description: "شروحات وتدبرات منهجية لسور القرآن الكريم مرتّبة حسب ترتيب المصحف الشريف." },
  "هدايات الأجزاء": { sortOrder: 2, category: "تفسير القرآن الكريم", coverAccent: "purple", description: "وقفة وهدايات إيمانية مع أجزاء القرآن الكريم بالترتيب." },
  "خرائط تدبرية": { sortOrder: 3, category: "تفسير القرآن الكريم", coverAccent: "teal", description: "خرائط ذهنية وتدبرية مصورة وملفات PDF لتلخيص السور والمعاني القرآنية." },
  "مواسم الطاعات": { sortOrder: 4, category: "التربية الإيمانية", coverAccent: "rose", description: "دروس ومواعظ لمواسم الخير والطاعات (رمضان، ذو الحجة، ومواسم القربات)." },
  "دروس منوعة": { sortOrder: 5, category: "الدروس والمحاضرات", coverAccent: "plum", description: "محاضرات تربوية وإيمانية ولقاءات متنوعة للأستاذة فاطمة حجازي." },
};

function arabicIndicToAscii(str) {
  return String(str || "")
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)));
}

function normalizeArabicKey(str) {
  return arabicIndicToAscii(str)
    .replace(/[\u064B-\u065F\u0670]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/^سوره\s+/, "")
    .replace(/\s+/g, " ")
    .trim();
}

const MUSHAF_INDEX = new Map(
  MUSHAF_SURAHS.map((name, idx) => [normalizeArabicKey(name), idx + 1])
);

function getSurahOrder(folderName) {
  const norm = normalizeArabicKey(folderName);
  if (MUSHAF_INDEX.has(norm)) return MUSHAF_INDEX.get(norm);
  for (const [key, num] of MUSHAF_INDEX.entries()) {
    if (norm === key || norm.startsWith(key + " ") || norm.includes(" " + key)) {
      return num;
    }
  }
  return 999;
}

function cleanDisplayTitle(filenameWithoutExt) {
  let t = String(filenameWithoutExt || "")
    .replace(/[\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, "")
    .trim();
  // Strip leading "00 - ", "00 ", "01 - "
  t = t.replace(/^\s*[0-9٠-٩]+\s*[-_–—]+\s*/g, "");
  t = t.replace(/^\s*00\s+/g, "");
  // Strip repeated category prefixes
  t = t.replace(
    /^(?:قرآن كريم|قران كريم|سلاسل|دروس|محاضرات|رمضان|منوع|فاطمة حجازي|الاستاذة فاطمة حجازي|الأستاذة فاطمة حجازي)\s*[-_–—:]+\s*/gi,
    ""
  );
  t = t.replace(/^\s*[0-9٠-٩]+\s*[-_–—]+\s*/g, "");
  // Strip leading & trailing decorative emojis / symbols
  t = t.replace(/^[\p{Emoji_Presentation}\p{Extended_Pictographic}\u200D\uFE0F\s•·*]+/gu, "");
  t = t.replace(/[\p{Emoji_Presentation}\p{Extended_Pictographic}\u200D\uFE0F\s•·*]+$/gu, "");
  // Convert Arabic-Indic digits to clean standard digits and add space between Arabic letter and trailing digit
  t = arabicIndicToAscii(t);
  t = t.replace(/([\u0600-\u06FF])(\d+)/g, "$1 $2");
  t = t.replace(/[_]+/g, " ");
  t = t.replace(/ثوروا/g, "ثو\u0651\u0650روا");
  t = t.replace(/\s*[-–—]+\s*$/g, "");
  t = t.replace(/\s+/g, " ").trim();
  return t || filenameWithoutExt.trim();
}

function cleanImageTitle(filenameWithoutExt, folderTitle, indexOneBased) {
  const raw = String(filenameWithoutExt || "").trim();
  if (/^(whatsapp\s*image|img[_-]|photo[_-]|screenshot|\d{6,})/i.test(raw)) {
    return `خريطة تدبرية ${indexOneBased} — ${folderTitle}`;
  }
  return cleanDisplayTitle(raw);
}

function extractEpisodeNumber(cleanedTitle) {
  const ascii = arabicIndicToAscii(cleanedTitle);
  const matches = ascii.match(/\d+/g);
  if (!matches || matches.length === 0) return null;
  // Prefer the last number that isn't a 4-digit year (like 2020/2022/2023)
  for (let i = matches.length - 1; i >= 0; i--) {
    const n = Number(matches[i]);
    if (Number.isFinite(n) && (n < 1900 || n > 2100)) {
      return n;
    }
  }
  return null;
}

function createSlug(text, fallbackId) {
  const cleaned = String(text || "")
    .trim()
    .toLowerCase()
    .replace(/[^\u0600-\u06FFa-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return `${cleaned || "series"}-${fallbackId.slice(-4)}`;
}

function deterministicId(prefix, relPath) {
  const h = crypto.createHash("sha256").update(relPath).digest("hex").slice(0, 10);
  return `${prefix}-${h}`;
}

function hashFileSha256(filePath) {
  const hash = crypto.createHash("sha256");
  const fd = fs.openSync(filePath, "r");
  const buf = Buffer.alloc(1024 * 1024);
  try {
    let bytesRead;
    while ((bytesRead = fs.readSync(fd, buf, 0, buf.length, null)) > 0) {
      hash.update(buf.subarray(0, bytesRead));
    }
  } finally {
    fs.closeSync(fd);
  }
  return hash.digest("hex");
}

async function probeDurationSeconds(filePath) {
  if (!fs.existsSync(FFMPEG_BIN)) return 0;
  try {
    await execFileAsync(FFMPEG_BIN, ["-i", filePath], { timeout: 15000 });
    return 0;
  } catch (err) {
    const stderr = String(err?.stderr || "");
    const m = stderr.match(/Duration:\s*(\d{2}):(\d{2}):(\d{2})/);
    if (!m) return 0;
    return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
  }
}

function loadManifest() {
  try {
    if (fs.existsSync(MANIFEST_PATH)) {
      return JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8"));
    }
  } catch {
    // ignore
  }
  return { byHash: {} };
}

function saveManifest(manifest) {
  fs.mkdirSync(path.dirname(MANIFEST_PATH), { recursive: true });
  fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2), "utf8");
}

function getMimeType(ext) {
  const e = ext.toLowerCase();
  if (e === ".mp3") return "audio/mpeg";
  if (e === ".m4a") return "audio/mp4";
  if (e === ".wav") return "audio/wav";
  if (e === ".ogg") return "audio/ogg";
  if (e === ".pdf") return "application/pdf";
  if (e === ".png") return "image/png";
  if (e === ".webp") return "image/webp";
  return "image/jpeg";
}

function makeR2Key(kind, sha256, ext) {
  return `library/${kind}/${sha256.slice(0, 16)}${ext.toLowerCase()}`;
}

const WRANGLER_JS =
  "C:\\Users\\MOI\\AppData\\Local\\npm-cache\\_npx\\32026684e21afda6\\node_modules\\wrangler\\bin\\wrangler.js";

async function runWrangler(args, timeoutMs = 300000) {
  return execFileAsync(process.execPath, [WRANGLER_JS, ...args], {
    timeout: timeoutMs,
    maxBuffer: 10 * 1024 * 1024,
    shell: false,
  });
}

async function uploadToR2(localFilePath, r2Key, contentType) {
  const args = [
    "r2",
    "object",
    "put",
    `${R2_BUCKET}/${r2Key}`,
    "--file",
    localFilePath,
    "--content-type",
    contentType,
    "--remote",
  ];
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      await runWrangler(args, 300000);
      return `${R2_PUBLIC_URL}/${r2Key}`;
    } catch (err) {
      if (attempt === 3) throw err;
      await new Promise((r) => setTimeout(r, 2000 * attempt));
    }
  }
  throw new Error(`Failed uploading ${r2Key}`);
}

function sqlStr(val) {
  if (val === null || val === undefined) return "NULL";
  return `'${String(val).replace(/'/g, "''")}'`;
}

async function main() {
  if (!fs.existsSync(DESKTOP_ROOT)) {
    throw new Error(`Desktop folder not found: ${DESKTOP_ROOT}`);
  }

  const manifest = loadManifest();
  const seriesList = [];
  const lessonsList = [];
  const uploadQueue = []; // { sha256, localPath, r2Key, contentType, isAudio, relPath }
  const seenHashesInQueue = new Set();

  const rootDirs = fs
    .readdirSync(DESKTOP_ROOT, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .sort((a, b) => {
      const oa = ROOT_CONFIG[a.name]?.sortOrder ?? 99;
      const ob = ROOT_CONFIG[b.name]?.sortOrder ?? 99;
      return oa - ob || a.name.localeCompare(b.name, "ar");
    });

  function walkSeries(absDir, relPosix, parentId, rootName, depth) {
    const folderName = path.basename(absDir);
    const id = deterministicId("ser", relPosix);
    const rootCfg = ROOT_CONFIG[rootName] || {
      sortOrder: 50,
      category: "الدروس والمحاضرات",
      coverAccent: "emerald",
      description: "",
    };

    let sortOrder = 0;
    if (depth === 0) {
      sortOrder = rootCfg.sortOrder;
    } else if (rootName === "تدبر السور" && depth === 1) {
      sortOrder = getSurahOrder(folderName);
    } else {
      const ep = extractEpisodeNumber(folderName);
      sortOrder = ep !== null ? ep : 500;
    }

    const entries = fs.readdirSync(absDir, { withFileTypes: true });
    const subDirs = entries.filter((e) => e.isDirectory());
    const files = entries.filter((e) => e.isFile());

    const mindMaps = [];
    const pdfs = [];
    const directAudioFiles = [];

    let imgIdx = 0;
    for (const f of files.sort((a, b) => a.name.localeCompare(b.name, "ar"))) {
      const ext = path.extname(f.name).toLowerCase();
      const baseName = path.basename(f.name, path.extname(f.name));
      const relFilePosix = `${relPosix}/${f.name}`;
      let actualLocalPath = path.join(absDir, f.name);
      let actualExt = ext;

      if (ext === ".mp4") {
        const pre = PRECONVERTED_MP4_MAP[relFilePosix];
        if (pre && fs.existsSync(pre)) {
          actualLocalPath = pre;
          actualExt = ".mp3";
        }
      }

      if ([".mp3", ".m4a", ".wav", ".ogg", ".mp4"].includes(actualExt)) {
        const sha256 = hashFileSha256(actualLocalPath);
        const r2Key = makeR2Key("audio", sha256, actualExt);
        const url = `${R2_PUBLIC_URL}/${r2Key}`;
        if (!manifest.byHash[sha256] && !seenHashesInQueue.has(sha256)) {
          seenHashesInQueue.add(sha256);
          uploadQueue.push({
            sha256,
            localPath: actualLocalPath,
            r2Key,
            contentType: getMimeType(actualExt),
            isAudio: true,
            relPath: relFilePosix,
          });
        }
        const cleanedTitle = cleanDisplayTitle(baseName);
        const epNum = extractEpisodeNumber(cleanedTitle);
        directAudioFiles.push({
          id: deterministicId("les", relFilePosix),
          title: cleanedTitle,
          seriesId: id,
          episodeNumber: epNum,
          category: rootCfg.category,
          audioUrl: url,
          sha256,
          relFilePosix,
          mtime: fs.statSync(actualLocalPath).mtime.toISOString().slice(0, 10),
        });
      } else if ([".jpg", ".jpeg", ".png", ".webp"].includes(actualExt)) {
        imgIdx += 1;
        const sha256 = hashFileSha256(actualLocalPath);
        const r2Key = makeR2Key("mindmaps", sha256, actualExt);
        const url = `${R2_PUBLIC_URL}/${r2Key}`;
        if (!manifest.byHash[sha256] && !seenHashesInQueue.has(sha256)) {
          seenHashesInQueue.add(sha256);
          uploadQueue.push({
            sha256,
            localPath: actualLocalPath,
            r2Key,
            contentType: getMimeType(actualExt),
            isAudio: false,
            relPath: relFilePosix,
          });
        }
        mindMaps.push({
          url,
          title: cleanImageTitle(baseName, folderName, imgIdx),
        });
      } else if (actualExt === ".pdf") {
        const sha256 = hashFileSha256(actualLocalPath);
        const r2Key = makeR2Key("pdfs", sha256, actualExt);
        const url = `${R2_PUBLIC_URL}/${r2Key}`;
        if (!manifest.byHash[sha256] && !seenHashesInQueue.has(sha256)) {
          seenHashesInQueue.add(sha256);
          uploadQueue.push({
            sha256,
            localPath: actualLocalPath,
            r2Key,
            contentType: "application/pdf",
            isAudio: false,
            relPath: relFilePosix,
          });
        }
        pdfs.push({
          url,
          title: cleanDisplayTitle(baseName),
        });
      }
    }

    // Sort direct lessons naturally by episodeNumber then Arabic title
    directAudioFiles.sort((a, b) => {
      if (a.episodeNumber !== null && b.episodeNumber !== null && a.episodeNumber !== b.episodeNumber) {
        return a.episodeNumber - b.episodeNumber;
      }
      if (a.episodeNumber !== null && b.episodeNumber === null) return -1;
      if (a.episodeNumber === null && b.episodeNumber !== null) return 1;
      return a.title.localeCompare(b.title, "ar");
    });

    const nowIso = new Date().toISOString();
    seriesList.push({
      id,
      title: folderName.trim().replace(/ثوروا/g, "ثو\u0651\u0650روا"),
      slug: createSlug(folderName, id),
      parentId,
      category: rootCfg.category,
      description: depth === 0 ? rootCfg.description : "",
      status: "ongoing",
      coverAccent: rootCfg.coverAccent,
      sortOrder,
      mindMapImages: mindMaps,
      pdfAttachments: pdfs,
      createdAt: nowIso,
    });

    for (let idx = 0; idx < directAudioFiles.length; idx++) {
      const a = directAudioFiles[idx];
      lessonsList.push({
        id: a.id,
        title: a.title,
        seriesId: a.seriesId,
        episodeNumber: a.episodeNumber !== null ? a.episodeNumber : idx + 1,
        category: a.category,
        description: "",
        notes: "",
        audioUrl: a.audioUrl,
        archiveIdentifier: "",
        durationSeconds: manifest.byHash[a.sha256]?.durationSeconds || 0,
        publishedAt: a.mtime || nowIso.slice(0, 10),
        playsCount: 0,
        downloadsCount: 0,
        isFeatured: false,
        mindMapImages: [],
        sha256: a.sha256,
        createdAt: nowIso,
      });
    }

    // Recurse into subdirectories
    subDirs.sort((a, b) => {
      if (rootName === "تدبر السور" && depth === 0) {
        return getSurahOrder(a.name) - getSurahOrder(b.name) || a.name.localeCompare(b.name, "ar");
      }
      return a.name.localeCompare(b.name, "ar");
    });
    for (const sub of subDirs) {
      walkSeries(path.join(absDir, sub.name), `${relPosix}/${sub.name}`, id, rootName, depth + 1);
    }
  }

  for (const rootDir of rootDirs) {
    walkSeries(path.join(DESKTOP_ROOT, rootDir.name), rootDir.name, null, rootDir.name, 0);
  }

  console.log(
    `Scanned: ${seriesList.length} series | ${lessonsList.length} audio lessons | ${uploadQueue.length} unique files pending R2 upload`
  );

  if (DRY_RUN) {
    console.log("\n--- Root Series ---");
    for (const s of seriesList.filter((x) => !x.parentId)) {
      console.log(`  [${s.sortOrder}] ${s.title} (mindMaps: ${s.mindMapImages.length}, pdfs: ${s.pdfAttachments.length})`);
    }
    console.log("\n--- First 15 Surahs in تدبر السور (Mushaf Order) ---");
    const tadabburId = seriesList.find((x) => !x.parentId && x.title === "تدبر السور")?.id;
    for (const s of seriesList.filter((x) => x.parentId === tadabburId).slice(0, 15)) {
      console.log(`  [${s.sortOrder}] ${s.title}`);
    }
    console.log("\n--- Sample 15 Cleaned Lesson Titles ---");
    for (const l of lessonsList.slice(0, 15)) {
      console.log(`  [#${l.episodeNumber}] ${l.title}`);
    }
    return;
  }

  // Upload queue with bounded concurrency + incremental manifest persistence
  let completed = 0;
  let failed = 0;
  let nextIdx = 0;

  async function worker() {
    while (true) {
      const idx = nextIdx++;
      if (idx >= uploadQueue.length) break;
      const item = uploadQueue[idx];
      try {
        const durationSeconds = item.isAudio ? await probeDurationSeconds(item.localPath) : 0;
        const url = await uploadToR2(item.localPath, item.r2Key, item.contentType);
        manifest.byHash[item.sha256] = {
          url,
          r2Key: item.r2Key,
          durationSeconds,
          uploadedAt: new Date().toISOString(),
        };
        saveManifest(manifest);
        completed += 1;
        if (completed === 1 || completed % 5 === 0 || completed === uploadQueue.length) {
          console.log(`Uploaded ${completed}/${uploadQueue.length} (${item.relPath})`);
        }
      } catch (err) {
        failed += 1;
        console.error(`FAILED [${item.relPath}]:`, err?.message || err);
      }
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
  if (failed > 0) {
    throw new Error(`${failed} uploads failed. Re-run script to resume automatically.`);
  }

  // Fill durations from manifest & preserve existing AI summaries/PDFs/counts from local DB
  const localDb = JSON.parse(fs.readFileSync(LOCAL_DB_PATH, "utf8"));
  const prevById = new Map((localDb.lessons || []).map((x) => [x.id, x]));
  for (const l of lessonsList) {
    const prev = prevById.get(l.id);
    l.durationSeconds = manifest.byHash[l.sha256]?.durationSeconds || l.durationSeconds || 0;
    if (prev) {
      l.playsCount = prev.playsCount || 0;
      l.downloadsCount = prev.downloadsCount || 0;
      if (prev.pdfArUrl) l.pdfArUrl = prev.pdfArUrl;
      if (prev.pdfEnUrl) l.pdfEnUrl = prev.pdfEnUrl;
      if (prev.summaryAr) l.summaryAr = prev.summaryAr;
      if (prev.themesAr) l.themesAr = prev.themesAr;
      if (prev.takeawaysAr) l.takeawaysAr = prev.takeawaysAr;
      if (prev.summaryEn) l.summaryEn = prev.summaryEn;
      if (prev.themesEn) l.themesEn = prev.themesEn;
      if (prev.takeawaysEn) l.takeawaysEn = prev.takeawaysEn;
    }
    delete l.sha256;
  }

  // Update local data/db.json (preserving settings, notifications, admins)
  localDb.series = seriesList;
  localDb.lessons = lessonsList;
  fs.writeFileSync(LOCAL_DB_PATH, JSON.stringify(localDb, null, 2), "utf8");
  console.log(`Updated local ${LOCAL_DB_PATH}`);

  if (!SKIP_D1) {
    // Ensure new series columns exist on D1
    for (const alter of [
      "ALTER TABLE series ADD COLUMN mind_map_images TEXT DEFAULT '[]'",
      "ALTER TABLE series ADD COLUMN pdf_attachments TEXT DEFAULT '[]'",
      "ALTER TABLE lessons ADD COLUMN downloads_count INTEGER NOT NULL DEFAULT 0",
    ]) {
      try {
        await runWrangler(
          ["d1", "execute", D1_DB_NAME, "--remote", "--command", alter],
          60000
        );
      } catch {
        // Already exists
      }
    }

    const sqlLines = ["DELETE FROM lessons;", "DELETE FROM series;"];
    for (const s of seriesList) {
      sqlLines.push(
        `INSERT INTO series (id, title, slug, parent_id, category, description, status, cover_accent, sort_order, mind_map_images, pdf_attachments, created_at) VALUES (${sqlStr(s.id)}, ${sqlStr(s.title)}, ${sqlStr(s.slug)}, ${sqlStr(s.parentId)}, ${sqlStr(s.category)}, ${sqlStr(s.description)}, ${sqlStr(s.status)}, ${sqlStr(s.coverAccent)}, ${Number(s.sortOrder || 0)}, ${sqlStr(JSON.stringify(s.mindMapImages || []))}, ${sqlStr(JSON.stringify(s.pdfAttachments || []))}, ${sqlStr(s.createdAt)});`
      );
    }
    for (const l of lessonsList) {
      sqlLines.push(
        `INSERT INTO lessons (id, title, series_id, episode_number, category, description, notes, audio_url, archive_identifier, duration_seconds, published_at, plays_count, downloads_count, is_featured, mind_map_images, created_at) VALUES (${sqlStr(l.id)}, ${sqlStr(l.title)}, ${sqlStr(l.seriesId)}, ${l.episodeNumber === null ? "NULL" : Number(l.episodeNumber)}, ${sqlStr(l.category)}, ${sqlStr(l.description)}, ${sqlStr(l.notes)}, ${sqlStr(l.audioUrl)}, ${sqlStr(l.archiveIdentifier)}, ${Number(l.durationSeconds || 0)}, ${sqlStr(l.publishedAt)}, 0, 0, 0, '[]', ${sqlStr(l.createdAt)});`
      );
    }

    const sqlPath = path.join(SCRATCH_DIR, "sync_d1_library.sql");
    fs.writeFileSync(sqlPath, sqlLines.join("\n"), "utf8");
    console.log(`Executing D1 sync SQL (${sqlLines.length} statements)...`);
    await runWrangler(["d1", "execute", D1_DB_NAME, "--remote", "--file", sqlPath], 120000);
    console.log("SUCCESS! Cloudflare D1 updated with new hierarchy and lessons.");
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
