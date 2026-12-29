// @ts-nocheck
/* eslint-disable */
// GrafKata synthesizer by the project owner, kept as-is (github poooaaa/browbro-ai).
/**
 * ============================================================================
 * GrafKata Portable Text Synthesizer — Single-File Zero-Config Edition
 * ============================================================================
 *
 * INSTRUKSI UNTUK AI / DEVELOPER:
 *   "Tambahkan fitur sintesis teks tanpa AI di file ini apa adanya ke proyek."
 *
 * 1. INSTALASI LIBRARY WAJIB (jalankan sebelum mengimpor file ini):
 *      npm install franc-min stopword compromise
 *
 * 2. DEKLARASI TIPE TYPESCRIPT (buat jika proyek memakai TS & muncul error
 *    TS7016 pada modul `stopword`):
 *      // src/types/stopword.d.ts
 *      declare module 'stopword' {
 *        export const eng: string[];
 *        export const ind: string[];
 *      }
 *
 * 3. FUNGSI SETIAP LIBRARY (100% tanpa daftar kata manual & 100% tanpa AI):
 *      - franc-min   : Deteksi bahasa statistik trigram karakter (ind vs eng)
 *                      untuk menghapus otomatis kalimat Bahasa Indonesia.
 *      - stopword    : Korpus stopword standar (eng: 108 kata, ind: 753 kata)
 *                      untuk membersihkan kata Bahasa Indonesia selipan dan
 *                      menghitung kemiripan topik tanpa kata fungsi.
 *      - compromise  : POS tagger bahasa Inggris kontekstual (Verb, Noun,
 *                      Preposition, Conjunction, Gerund, Participle, Modal)
 *                      untuk memeriksa tata bahasa, pembuka, penutup, dan
 *                      kecocokan peran sintaksis saat menggabungkan kalimat.
 *      - TF-IDF      : Dihitung otomatis dari korpus artikel untuk bobot
 *                      kemiripan konteks (cosine similarity) & jembatan lemah.
 *
 * 4. FITUR LENGKAP YANG SUDAH AKTIF OTOMATIS (ZERO CONFIG / TANPA SETTINGAN):
 *      - Algoritma terbaik permanen: Trigram + Beam Search (K = 16) dengan
 *        Katz-style Backoff 4-gram -> 3-gram -> 2-gram.
 *      - TANPA BATAS jumlah kata per kalimat: setiap jalur selalu ditelusuri
 *        hingga akhir kalimat alami (<END>) agar tidak ada kata terpotong.
 *      - TANPA BATAS jumlah kalimat: seluruh kalimat unik yang koheren dan
 *        saling melengkapi dari semua artikel digabungkan jadi satu ringkasan.
 *      - Pencarian Beam per peran paragraf (intro -> body -> conclusion):
 *        kalimat pembuka, isi teknis, dan kesimpulan mendapat ruang eksplorasi
 *        masing-masing sehingga tidak saling menyingkirkan.
 *      - Penyaring Bahasa Indonesia otomatis: kalimat Indonesia dibuang penuh,
 *        sedangkan kata Indonesia selipan di kalimat Inggris dibersihkan lalu
 *        diverifikasi ulang oleh `franc-min` dan `compromise`.
 *      - Pengaman tata bahasa Inggris ketat berbasis `compromise`:
 *          * Guard SVO (mencegah lompatan objek preposisi/verba ke subjek baru)
 *          * Guard subordinator (mencegah kalimat kehilangan "When/Whenever")
 *          * Detektor comma splice, run-on double verb, dan klausa tanpa verba
 *          * Pemeriksa pembuka bersih & penutup kalimat alami (tanpa menggantung)
 *      - Deduplikasi konten via Jaccard similarity agar ide tidak berulang.
 *      - Provenance / pelacakan sumber lengkap untuk setiap kata & lompatan.
 *
 * 5. CONTOH PEMAKAIAN (LANGSUNG PAKAI, TANPA KONFIGURASI APAPUN):
 *
 *      import { synthesize } from './grafkata-synthesizer';
 *
 *      const result = synthesize(
 *        [
 *          {
 *            id: 'S1',
 *            title: 'Article 1',
 *            text: 'First paragraph...\n\nBody paragraph...\n\nConclusion...',
 *          },
 *          {
 *            id: 'S2',
 *            title: 'Article 2',
 *            text: 'English text... Kalimat Indonesia ini otomatis dihapus.',
 *          },
 *        ],
 *        'smartphone battery drain weak cellular signal',
 *      );
 *
 *      console.log(result.summary);   // Gabungan maksimal semua kalimat unik
 *      console.log(result.sentences); // Rincian kalimat + skor + sumber kata
 *      console.log(result.stats);     // Statistik graf, paragraf, & filter ID
 *
 * Kompatibilitas: React, Vite, Next.js, Node.js 18+, Bun, Deno (100% offline).
 * ============================================================================
 */

import { francAll } from 'franc-min';
import { eng as ENG_STOPWORDS_LIST, ind as IND_STOPWORDS_LIST } from 'stopword';
import nlp from 'compromise';

export type PortableAlgorithm = 'bigram' | 'trigram_greedy' | 'trigram_beam';
export type PortableCoherence = 'strict' | 'balanced' | 'creative';
export type ParagraphRole = 'intro' | 'body' | 'conclusion';

export interface PortableArticleInput {
  id: string;
  title?: string;
  text: string;
}

/**
 * Opsi lanjutan bersifat opsional penuh. Nilai bawaan sudah disetel ke
 * konfigurasi terbaik (Trigram + Beam K=16, ketat, tanpa batas kata/kalimat).
 */
export interface PortableSynthesisConfig {
  algorithm: PortableAlgorithm;
  coherenceLevel: PortableCoherence;
  /** 0 = tanpa batas kata (berjalan hingga akhir kalimat alami <END>) */
  maxWords: number;
  minWords: number;
  beamWidth: number;
  queryBonus: number;
  /** 0 = tanpa batas jumlah kalimat (ambil semua kalimat unik terbaik) */
  sentenceCount: number;
  stripIndonesian: boolean;
  paragraphAware: boolean;
}

export const DEFAULT_SYNTHESIS_CONFIG: PortableSynthesisConfig = {
  algorithm: 'trigram_beam',
  coherenceLevel: 'strict',
  maxWords: 0,
  minWords: 10,
  beamWidth: 16,
  queryBonus: 4.5,
  sentenceCount: 0,
  stripIndonesian: true,
  paragraphAware: true,
};

export interface PortableTokenTrace {
  word: string;
  index: number;
  edgeWeight: number;
  sources: string[];
  isQueryMatch: boolean;
  isBridge: boolean;
  isJump: boolean;
  usedBackoff: boolean;
}

export interface PortableSentenceOutput {
  text: string;
  rawWords: string[];
  tokens: PortableTokenTrace[];
  score: number;
  coherenceScore: number;
  noveltyPct: number;
  jumpCount: number;
  bridgeCount: number;
  uniqueSources: string[];
  longestVerbatimWords: number;
  longestVerbatimSource: string | null;
  longestVerbatimPhrase: string;
  queryHits: string[];
  endedNaturally: boolean;
  hasPredicate: boolean;
  dominantRole: ParagraphRole;
  paragraphCount: number;
}

export interface PortableBeamCandidate {
  rank: number;
  text: string;
  words: string[];
  totalScore: number;
  weightScore: number;
  queryScore: number;
  bridgeBonus: number;
  noveltyPenalty: number;
  uniqueSourceCount: number;
  jumpCount: number;
  longestVerbatimWords: number;
  dominantRole: ParagraphRole;
}

export interface PortableSynthesisStats {
  activeSourceCount: number;
  totalParagraphsParsed: number;
  relevantParagraphsCount: number;
  totalSentencesParsed: number;
  keptEnglishSentences: number;
  removedIndonesianSentences: number;
  removedIndonesianWords: number;
  totalTokensParsed: number;
  uniqueNodes: number;
  uniqueBigramEdges: number;
  uniqueTrigramKeys: number;
  uniqueFourgramKeys: number;
  bridgeNodesCount: number;
  executionMs: number;
}

export interface PortableSynthesisOutput {
  algorithm: PortableAlgorithm;
  summary: string;
  sentences: PortableSentenceOutput[];
  beamCandidates: PortableBeamCandidate[];
  stats: PortableSynthesisStats;
  removedSamples: string[];
  warning?: string;
}

// Konstanta pengaman internal (bukan pembatas hasil, hanya pencegah infinite loop)
const END_TOKEN = '<END>';
const SAFETY_MAX_WORDS_PER_SENTENCE = 500;
const SAFETY_MAX_INPUT_SENTENCE_WORDS = 250;

// Diambil langsung dari library `stopword` (tanpa daftar manual)
const EN_STOPWORDS = new Set(ENG_STOPWORDS_LIST.map((w) => w.toLowerCase()));
const ID_STOPWORDS = new Set(
  IND_STOPWORDS_LIST.map((w) => w.toLowerCase()).filter((w) => !EN_STOPWORDS.has(w)),
);

const wordTagCache = new Map<string, Set<string>>();
const prepLikeCache = new Map<string, boolean>();

function getPosTags(word: string): Set<string> {
  const clean = word.toLowerCase().replace(/[^a-z']/g, '');
  if (!clean) return new Set();
  const cached = wordTagCache.get(clean);
  if (cached) return cached;

  const doc = nlp(clean);
  const terms = doc.json()?.[0]?.terms;
  const tags = new Set<string>(Array.isArray(terms?.[0]?.tags) ? terms[0].tags : []);
  wordTagCache.set(clean, tags);
  return tags;
}

function isKnownEnglishWord(word: string): boolean {
  const clean = word.toLowerCase().replace(/[^a-z]/g, '');
  if (!clean) return false;
  if (EN_STOPWORDS.has(clean)) return true;
  const tags = getPosTags(clean);
  return (
    tags.has('Verb') ||
    tags.has('Adjective') ||
    tags.has('Adverb') ||
    tags.has('Preposition') ||
    tags.has('Conjunction') ||
    tags.has('Determiner') ||
    tags.has('Pronoun') ||
    tags.has('Auxiliary') ||
    tags.has('Modal') ||
    tags.has('Value')
  );
}

// ============================================================================
// 1. Deteksi & Penghapusan Bahasa Indonesia Otomatis (`franc-min` + `stopword`)
// ============================================================================

export function isIndonesianWord(rawWord: string): boolean {
  const w = rawWord.toLowerCase().replace(/^[^a-z]+|[^a-z]+$/g, '');
  if (!w || w.length < 2) return false;
  if (EN_STOPWORDS.has(w)) return false;
  if (ID_STOPWORDS.has(w) && !isKnownEnglishWord(w)) return true;
  return false;
}

export function scoreSentenceLanguage(sentence: string): {
  isIndonesian: boolean;
  engScore: number;
  indScore: number;
  idStopwordHits: number;
} {
  const cleaned = sentence.replace(/\s+/g, ' ').trim();
  if (cleaned.length < 10) {
    return { isIndonesian: false, engScore: 1, indScore: 0, idStopwordHits: 0 };
  }

  const scores = francAll(cleaned, { minLength: 10, only: ['eng', 'ind'] });
  const scoreMap = new Map<string, number>(scores);
  const engScore = scoreMap.get('eng') ?? 0;
  const indScore = scoreMap.get('ind') ?? 0;

  const words = cleaned
    .toLowerCase()
    .replace(/[^a-z\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);

  const idStopwordHits = words.filter((w) => isIndonesianWord(w)).length;
  const enStopwordHits = words.filter((w) => EN_STOPWORDS.has(w)).length;

  const isIndonesian =
    (indScore > engScore && indScore >= 0.7 && idStopwordHits >= 1) ||
    indScore > engScore + 0.08 ||
    (idStopwordHits >= 2 && idStopwordHits >= enStopwordHits);

  return { isIndonesian, engScore, indScore, idStopwordHits };
}

function tryCleanMixedSentence(rawSent: string): {
  keep: boolean;
  cleanedText: string;
  removedWords: number;
} {
  const lang = scoreSentenceLanguage(rawSent);
  if (!lang.isIndonesian) {
    return { keep: true, cleanedText: rawSent, removedWords: 0 };
  }

  const rawTokens = rawSent.split(/\s+/).filter(Boolean);
  const filtered: string[] = [];
  let removed = 0;

  for (const tok of rawTokens) {
    const clean = tok.toLowerCase().replace(/^[^a-z]+|[^a-z]+$/g, '');
    if (clean && isIndonesianWord(clean)) {
      removed++;
      continue;
    }
    filtered.push(tok);
  }

  if (removed > 0 && filtered.length >= 6) {
    const candidate = filtered.join(' ');
    const recheck = scoreSentenceLanguage(candidate);
    const hasVerb = nlp(candidate).verbs().length > 0;
    if (
      !recheck.isIndonesian &&
      recheck.engScore >= 0.7 &&
      hasVerb &&
      removed <= Math.floor(rawTokens.length * 0.3)
    ) {
      return { keep: true, cleanedText: candidate, removedWords: removed };
    }
  }

  return { keep: false, cleanedText: '', removedWords: 0 };
}

// ============================================================================
// 2. Analisis Tata Bahasa Inggris Otomatis Berbasis `compromise`
// ============================================================================

function hasEnglishPredicate(textOrWords: string | string[]): boolean {
  const text = Array.isArray(textOrWords)
    ? textOrWords.filter((w) => w !== ',').join(' ')
    : textOrWords;
  if (!text || text.split(/\s+/).length < 4) return false;
  return nlp(text).verbs().length > 0;
}

function isGoodEnglishEnding(words: string[]): boolean {
  const clean = words.filter((w) => w !== ',');
  if (clean.length < 5) return false;
  const last = clean[clean.length - 1];
  if (last.length <= 2 && !/^\d+$/.test(last) && last !== '5g' && last !== '4g') return false;
  if (EN_STOPWORDS.has(last)) return false;

  const tags = getPosTags(last);
  if (
    tags.has('Determiner') ||
    tags.has('Preposition') ||
    tags.has('Conjunction') ||
    tags.has('Modal') ||
    tags.has('Auxiliary') ||
    tags.has('Possessive') ||
    (last.includes('-') && !tags.has('Verb'))
  ) {
    return false;
  }
  return true;
}

function isDependentOpenerWord(word: string): boolean {
  const clean = word.toLowerCase().replace(/[^a-z]/g, '');
  if (!clean) return true;
  const tags = getPosTags(clean);
  if (
    tags.has('Conjunction') ||
    tags.has('Preposition') ||
    tags.has('Relative') ||
    tags.has('Auxiliary') ||
    tags.has('PastTense') ||
    tags.has('Participle')
  ) {
    return true;
  }
  if (clean.length >= 6 && clean.endsWith('ed') && tags.has('Verb')) {
    return true;
  }
  return false;
}

function hasCleanOpeningClause(tokens: string[]): boolean {
  const clean = tokens.filter((w) => w !== ',');
  if (clean.length < 2) return false;
  if (isDependentOpenerWord(clean[0])) return false;

  // Tolak pembuka anaforis yang terputus dari konteks sebelumnya (mis. "This single adjustment...", "Those repeated...")
  if (nlp(clean[0]).has('(this|these|those|that|it|they|such)')) {
    return false;
  }

  const pairDoc = nlp(`${clean[0]} ${clean[1]}`);
  const firstTerms = pairDoc.json()?.[0]?.terms;
  const firstTags: string[] = Array.isArray(firstTerms?.[0]?.tags) ? firstTerms[0].tags : [];
  if (
    firstTags.includes('Conjunction') ||
    firstTags.includes('Preposition') ||
    firstTags.includes('PastTense') ||
    firstTags.includes('Participle')
  ) {
    return false;
  }
  if (clean[0].endsWith('ed') && getPosTags(clean[1]).has('Preposition')) {
    return false;
  }
  return true;
}

function isClauseConnector(word: string): boolean {
  if (word === ',') return true;
  const tags = getPosTags(word);
  return tags.has('Conjunction') || tags.has('Relative');
}

function isFiniteVerbToken(word: string): boolean {
  const tags = getPosTags(word);
  return tags.has('Verb') && !tags.has('Gerund') && !tags.has('Infinitive') && !tags.has('Modal');
}

function isPrepositionOrDeterminer(word: string): boolean {
  const tags = getPosTags(word);
  return tags.has('Preposition') || tags.has('Determiner');
}

function isSubordinatorWord(word: string): boolean {
  if (!word || word === ',') return false;
  const tags = getPosTags(word);
  return tags.has('Conjunction') || tags.has('QuestionWord');
}

function getContextualTerms(text: string): Array<{ text: string; normal: string; tags: string[] }> {
  const doc = nlp(text);
  const terms = doc.json()?.[0]?.terms;
  if (!Array.isArray(terms)) return [];
  return terms.map((t: { text?: string; normal?: string; tags?: string[] }) => ({
    text: t.text ?? '',
    normal: (t.normal ?? t.text ?? '').toLowerCase(),
    tags: Array.isArray(t.tags) ? t.tags : [],
  }));
}

function isFiniteContextualVerb(
  terms: Array<{ text: string; normal: string; tags: string[] }>,
  idx: number,
): boolean {
  const term = terms[idx];
  if (!term) return false;
  const tags = term.tags;
  if (!tags.includes('Verb')) return false;
  if (
    tags.includes('Gerund') ||
    tags.includes('Participle') ||
    tags.includes('Modal') ||
    tags.includes('Particle')
  ) {
    return false;
  }
  const prev = idx > 0 ? terms[idx - 1] : null;
  if (prev && prev.normal === 'to') return false;
  const next = idx + 1 < terms.length ? terms[idx + 1] : null;
  if (
    tags.includes('PastTense') &&
    next &&
    next.tags.includes('Preposition') &&
    !prev?.tags.includes('Auxiliary')
  ) {
    return false;
  }
  return true;
}

function findBridgeEndIndexInSentence(
  sentTokens: string[],
  bridgeTokens: string[],
): number {
  const bLen = bridgeTokens.length;
  if (bLen === 0 || sentTokens.length < bLen) return -1;
  for (let i = 0; i <= sentTokens.length - bLen; i++) {
    let ok = true;
    for (let j = 0; j < bLen; j++) {
      if (sentTokens[i + j] !== bridgeTokens[j]) {
        ok = false;
        break;
      }
    }
    if (ok) return i + bLen - 1;
  }
  return -1;
}

function isPrepLikeWord(word: string): boolean {
  const clean = word.toLowerCase().replace(/[^a-z]/g, '');
  if (!clean) return false;
  const cached = prepLikeCache.get(clean);
  if (cached !== undefined) return cached;

  const baseTags = getPosTags(clean);
  let result = baseTags.has('Preposition');
  // Probe kontekstual `compromise` untuk mengenali preposisi/partikel seperti "over", "into", "across", "through"
  if (
    !result &&
    EN_STOPWORDS.has(clean) &&
    !baseTags.has('Determiner') &&
    !baseTags.has('Pronoun') &&
    !baseTags.has('Conjunction') &&
    !baseTags.has('Auxiliary') &&
    !baseTags.has('Modal') &&
    !baseTags.has('QuestionWord')
  ) {
    const probeTerms = nlp(`it runs ${clean} the table`).json()?.[0]?.terms;
    const probeTags: string[] = Array.isArray(probeTerms?.[2]?.tags) ? probeTerms[2].tags : [];
    result = probeTags.includes('Preposition') || probeTags.includes('Particle');
  }

  prepLikeCache.set(clean, result);
  return result;
}

function isSyntacticallyIncompatibleJump(
  beamTokens: string[],
  bridgeTokens: string[],
  destMeta: ParsedSentenceMeta,
): boolean {
  const bridgeEndInDest = findBridgeEndIndexInSentence(destMeta.tokens, bridgeTokens);
  if (bridgeEndInDest < 0) return false;
  const bridgeStartInDest = bridgeEndInDest - bridgeTokens.length + 1;

  // 1. Jangan lompat ke tengah klausa subordinatif (mis. "Whenever weak cellular signal ...")
  //    yang punya koma di belakang bila kalimat kita tidak diawali subordinator.
  const beamStartsWithSub =
    beamTokens.length > 0 && (isSubordinatorWord(beamTokens[0]) || isPrepLikeWord(beamTokens[0]));
  if (!beamStartsWithSub && bridgeStartInDest > 0) {
    const destPrefix = destMeta.tokens.slice(Math.max(0, bridgeStartInDest - 2), bridgeStartInDest);
    const hasSubBeforeBridge = destPrefix.some((t) => isSubordinatorWord(t));
    const hasCommaLater = destMeta.tokens.slice(bridgeEndInDest + 1).includes(',');
    if (hasSubBeforeBridge && hasCommaLater) {
      return true;
    }
  }

  // 2. Guard SVO: periksa apakah lanjutan di kalimat tujuan langsung masuk ke kata kerja berhingga
  const destTail = destMeta.tokens.slice(
    bridgeEndInDest + 1,
    Math.min(destMeta.tokens.length, bridgeEndInDest + 5),
  );
  const clauseTail: string[] = [];
  for (const tok of destTail) {
    if (tok === ',' || isSubordinatorWord(tok) || isPrepLikeWord(tok)) break;
    clauseTail.push(tok);
  }
  let destContinuesWithFiniteVerb = false;
  if (clauseTail.length > 0) {
    const ctxPhrase = [...bridgeTokens, ...clauseTail].join(' ');
    const ctxTerms = getContextualTerms(ctxPhrase);
    for (let i = bridgeTokens.length; i < ctxTerms.length; i++) {
      if (isFiniteContextualVerb(ctxTerms, i)) {
        destContinuesWithFiniteVerb = true;
        break;
      }
    }
  }

  if (destContinuesWithFiniteVerb) {
    const beforeBridgeAll = beamTokens.slice(0, Math.max(0, beamTokens.length - bridgeTokens.length));
    let clauseStart = 0;
    for (let i = beforeBridgeAll.length - 1; i >= 0; i--) {
      const tok = beforeBridgeAll[i];
      const tags = getPosTags(tok);
      if (tok === ',' || tags.has('Conjunction') || tags.has('QuestionWord') || tags.has('Relative')) {
        clauseStart = i + 1;
        break;
      }
    }
    const activeClauseBeforeBridge = beforeBridgeAll.slice(clauseStart).filter((t) => t !== ',');
    if (activeClauseBeforeBridge.length > 0) {
      if (activeClauseBeforeBridge.some((t) => isPrepLikeWord(t))) {
        return true;
      }
      const beforeTerms = getContextualTerms(activeClauseBeforeBridge.join(' '));
      for (let i = 0; i < beforeTerms.length; i++) {
        if (isFiniteContextualVerb(beforeTerms, i)) {
          return true;
        }
      }
    }
  }

  return false;
}

function inspectEnglishSentenceGrammar(text: string): {
  hasCommaSplice: boolean;
  hasRunOnSplice: boolean;
} {
  const cleanText = text.replace(/\.+$/, '').trim();
  const clauses = cleanText
    .split(',')
    .map((c) => c.trim())
    .filter((c) => c.length > 0);

  let hasCommaSplice = false;
  if (clauses.length >= 2) {
    for (let i = 0; i < clauses.length - 1; i++) {
      const leftTerms = getContextualTerms(clauses[i]);
      const rightTerms = getContextualTerms(clauses[i + 1]);
      if (leftTerms.length === 0 || rightTerms.length === 0) continue;

      const leftStartsSub =
        leftTerms[0].tags.includes('Conjunction') ||
        leftTerms[0].tags.includes('QuestionWord') ||
        leftTerms[0].tags.includes('Preposition') ||
        leftTerms[0].tags.includes('Participle') ||
        (leftTerms[0].tags.includes('PastTense') &&
          (leftTerms[1]?.tags.includes('Preposition') ?? false));

      const rightFirst = rightTerms[0];
      const rightStartsLinked =
        rightFirst.tags.includes('Conjunction') ||
        rightFirst.tags.includes('QuestionWord') ||
        rightFirst.tags.includes('Relative') ||
        rightFirst.tags.includes('Gerund') ||
        rightFirst.tags.includes('Participle') ||
        rightFirst.tags.includes('Preposition') ||
        rightFirst.tags.includes('Adverb');

      if (!leftStartsSub && !rightStartsLinked) {
        const leftHasFinite = leftTerms.some((_, idx) => isFiniteContextualVerb(leftTerms, idx));
        const rightHasFinite = rightTerms.some((_, idx) => isFiniteContextualVerb(rightTerms, idx));
        if (leftHasFinite && rightHasFinite) {
          hasCommaSplice = true;
          break;
        }
      }
    }
  }

  let hasRunOnSplice = false;
  for (const clause of clauses) {
    const terms = getContextualTerms(clause);
    let sawFiniteMainVerb = false;
    let inPrepPhrase = false;

    for (let idx = 0; idx < terms.length; idx++) {
      const term = terms[idx];
      if (
        term.tags.includes('Conjunction') ||
        term.tags.includes('QuestionWord') ||
        term.tags.includes('Relative')
      ) {
        inPrepPhrase = false;
        sawFiniteMainVerb = false;
        continue;
      }
      if (term.tags.includes('Preposition') && term.normal !== 'to') {
        inPrepPhrase = true;
        continue;
      }
      if (isFiniteContextualVerb(terms, idx)) {
        if (inPrepPhrase && sawFiniteMainVerb) {
          hasRunOnSplice = true;
          break;
        }
        sawFiniteMainVerb = true;
      }
    }
    if (hasRunOnSplice) break;
  }

  // Guard klausa subordinatif tanpa kata kerja (mis. "complain that ... inside office buildings.")
  let hasVerblessSubClause = false;
  for (const clause of clauses) {
    const terms = getContextualTerms(clause);
    for (let idx = 0; idx < terms.length - 1; idx++) {
      const t = terms[idx];
      if (t.normal === 'that' || t.tags.includes('QuestionWord')) {
        const tail = terms.slice(idx + 1);
        const tailHasVerb = tail.some(
          (tt) => tt.tags.includes('Verb') || tt.tags.includes('Auxiliary') || tt.tags.includes('Modal'),
        );
        if (tail.length >= 3 && !tailHasVerb) {
          hasVerblessSubClause = true;
          break;
        }
      }
    }
    if (hasVerblessSubClause) break;
  }

  return { hasCommaSplice, hasRunOnSplice: hasRunOnSplice || hasVerblessSubClause };
}

// ============================================================================
// 3. Deteksi Paragraf, TF-IDF & Peran Retoris Otomatis
// ============================================================================

interface ParsedSentenceMeta {
  id: number;
  sourceLabel: string;
  paragraphIndex: number;
  role: ParagraphRole;
  paragraphRelevance: number;
  tokens: string[];
  contentSet: Set<string>;
  tfidf: Map<string, number>;
  tfidfNorm: number;
}

function splitParagraphBlocks(rawText: string): string[] {
  const normalized = rawText.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];
  const byBlank = normalized
    .split(/\n{2,}/)
    .map((p) => p.replace(/\n+/g, ' ').replace(/\s+/g, ' ').trim())
    .filter((p) => p.length >= 25);

  if (byBlank.length > 1) return byBlank;
  const byLine = normalized
    .split(/\n+/)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter((p) => p.length >= 25);
  return byLine.length > 0 ? byLine : [normalized];
}

function classifyParagraphRole(
  paragraphText: string,
  index: number,
  totalParagraphs: number,
): ParagraphRole {
  const doc = nlp(paragraphText);
  const modalCount = doc.match('#Modal').length;
  const imperativeOrAdvice = doc.match(
    '(should|must|can|helps|help|avoid|switch|enable|limit|keep)',
  ).length;

  if (totalParagraphs > 1 && index === totalParagraphs - 1) return 'conclusion';
  if (modalCount >= 1 && imperativeOrAdvice >= 2 && index > 0) return 'conclusion';
  if (index === 0) return 'intro';
  return 'body';
}

function splitRawSentences(paragraphText: string): string[] {
  const protectedText = paragraphText
    .replace(/\b(dr|prof|mr|mrs|ms|vs|etc|e\.g|i\.e|fig|no|inc|ltd|st|approx)\./gi, '$1 ')
    .replace(/(\d)\.(\d)/g, '$1$2');

  return protectedText
    .replace(/[!?;\u2026]+/g, '.')
    .split('.')
    .map((s) => s.trim())
    .filter((s) => s.split(/\s+/).filter(Boolean).length >= 5);
}

function tokenizeSentencePreservingCommas(rawSentence: string): string[] {
  const cleaned = rawSentence
    .replace(/["“”‘’()[\]{}:–—/\\|]+/g, ' ')
    .replace(/[^a-zA-Z0-9\s,'\-]/g, ' ')
    .toLowerCase()
    .replace(/,/g, ' , ');

  const rawTokens = cleaned
    .split(/\s+/)
    .map((t) => (t === ',' ? ',' : t.replace(/^['\-]+|['\-]+$/g, '')))
    .filter((t) => t === ',' || (t.length > 0 && /[a-z0-9]/.test(t)));

  const tokens: string[] = [];
  for (const tok of rawTokens) {
    if (tok === ',') {
      if (tokens.length > 0 && tokens[tokens.length - 1] !== ',') tokens.push(',');
    } else {
      tokens.push(tok);
    }
  }
  while (tokens[tokens.length - 1] === ',') tokens.pop();
  return tokens;
}

export function tokenizeEnglishQuery(query: string): string[] {
  const tokens = query
    .toLowerCase()
    .replace(/[^a-z0-9\s\-]/g, ' ')
    .split(/\s+/)
    .map((t) => t.replace(/^-+|-+$/g, ''))
    .filter(Boolean);

  const filtered = tokens.filter((t) => !EN_STOPWORDS.has(t) && !isIndonesianWord(t));
  return Array.from(
    new Set(filtered.length > 0 ? filtered : tokens.filter((t) => !EN_STOPWORDS.has(t))),
  );
}

function formatEnglishSentence(tokens: string[]): string {
  if (tokens.length === 0) return '';
  const cleaned = tokens
    .join(' ')
    .replace(/\s+,/g, ',')
    .replace(/,\s*,+/g, ',')
    .replace(/^,\s*|\s*,$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';
  const capped = cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
  return capped.endsWith('.') ? capped : capped + '.';
}

// ============================================================================
// 4. Graf Kata Multi-Orde (4-gram / Trigram / Bigram) + Skor TF-IDF Otomatis
// ============================================================================

interface EdgeStat {
  weight: number;
  paragraphBoostSum: number;
  sources: Set<string>;
  sentenceIds: Set<number>;
  roles: Set<ParagraphRole>;
}

interface ParsedCorpus {
  activeArticles: PortableArticleInput[];
  articleTokenSeqs: Array<{ shortLabel: string; flatSet: string }>;
  sentenceMetas: ParsedSentenceMeta[];
  bigram: Map<string, Map<string, EdgeStat>>;
  trigram: Map<string, Map<string, EdgeStat>>;
  fourgram: Map<string, Map<string, EdgeStat>>;
  nodeSources: Map<string, Set<string>>;
  nodeFreq: Map<string, number>;
  idfMap: Map<string, number>;
  weakBridgeThreshold: number;
  startUnigrams: Map<string, EdgeStat>;
  startBigrams: Map<string, EdgeStat>;
  totalParagraphs: number;
  relevantParagraphs: number;
  totalSentencesParsed: number;
  keptEnglishSentences: number;
  removedIndonesianSentences: number;
  removedIndonesianWords: number;
  removedSamples: string[];
  totalTokens: number;
  uniqueBigramEdges: number;
  bridgeNodesCount: number;
}

function getOrCreateEdge(
  graph: Map<string, Map<string, EdgeStat>>,
  key: string,
  next: string,
): EdgeStat {
  let branches = graph.get(key);
  if (!branches) {
    branches = new Map();
    graph.set(key, branches);
  }
  let stat = branches.get(next);
  if (!stat) {
    stat = {
      weight: 0,
      paragraphBoostSum: 0,
      sources: new Set(),
      sentenceIds: new Set(),
      roles: new Set(),
    };
    branches.set(next, stat);
  }
  return stat;
}

function buildEnglishCorpus(
  articles: PortableArticleInput[],
  querySet: Set<string>,
  config: PortableSynthesisConfig,
): ParsedCorpus {
  const bigram = new Map<string, Map<string, EdgeStat>>();
  const trigram = new Map<string, Map<string, EdgeStat>>();
  const fourgram = new Map<string, Map<string, EdgeStat>>();
  const nodeSources = new Map<string, Set<string>>();
  const nodeFreq = new Map<string, number>();
  const docFreq = new Map<string, number>();
  const startUnigrams = new Map<string, EdgeStat>();
  const startBigrams = new Map<string, EdgeStat>();
  const articleTokenSeqs: ParsedCorpus['articleTokenSeqs'] = [];
  const sentenceMetas: ParsedSentenceMeta[] = [];

  let totalParagraphs = 0;
  let relevantParagraphs = 0;
  let totalSentencesParsed = 0;
  let keptEnglishSentences = 0;
  let removedIndonesianSentences = 0;
  let removedIndonesianWords = 0;
  const removedSamples: string[] = [];
  let totalTokens = 0;
  let nextSentId = 0;

  for (const article of articles) {
    const paragraphs = splitParagraphBlocks(article.text);
    const flatTokens: string[] = [];

    paragraphs.forEach((paragraphText, pIdx) => {
      totalParagraphs++;
      const role = classifyParagraphRole(paragraphText, pIdx, paragraphs.length);

      const pLowerWords = new Set(
        paragraphText
          .toLowerCase()
          .replace(/[^a-z0-9\s]/g, ' ')
          .split(/\s+/)
          .filter(Boolean),
      );
      let qMatches = 0;
      for (const q of querySet) {
        if (pLowerWords.has(q)) qMatches++;
      }
      const paragraphRelevance =
        querySet.size > 0 ? 1 + (qMatches / querySet.size) * 1.4 : 1;
      if (qMatches > 0) relevantParagraphs++;

      const rawSentences = splitRawSentences(paragraphText);
      for (const rawSent of rawSentences) {
        totalSentencesParsed++;
        let effectiveSent = rawSent;

        if (config.stripIndonesian) {
          const check = tryCleanMixedSentence(rawSent);
          removedIndonesianWords += check.removedWords;
          if (!check.keep) {
            removedIndonesianSentences++;
            if (removedSamples.length < 8) {
              removedSamples.push(rawSent.length > 140 ? rawSent.slice(0, 137) + '...' : rawSent);
            }
            continue;
          }
          effectiveSent = check.cleanedText;
        }

        const tokens = tokenizeSentencePreservingCommas(effectiveSent);
        const wordOnly = tokens.filter((t) => t !== ',');
        // Tanpa batas ketat: terima kalimat panjang utuh hingga safety guard
        if (wordOnly.length < 5 || wordOnly.length > SAFETY_MAX_INPUT_SENTENCE_WORDS) continue;

        keptEnglishSentences++;
        const sentId = nextSentId++;
        totalTokens += wordOnly.length;
        flatTokens.push(...wordOnly, '|');

        const contentSet = new Set(wordOnly.filter((w) => !EN_STOPWORDS.has(w) && w.length >= 3));
        for (const w of contentSet) {
          docFreq.set(w, (docFreq.get(w) || 0) + 1);
        }

        sentenceMetas.push({
          id: sentId,
          sourceLabel: article.id,
          paragraphIndex: pIdx,
          role,
          paragraphRelevance,
          tokens,
          contentSet,
          tfidf: new Map(),
          tfidfNorm: 0,
        });

        const boost = config.paragraphAware ? paragraphRelevance : 1;

        const s0 = tokens[0];
        if (s0 && s0 !== ',') {
          const su = startUnigrams.get(s0) ?? {
            weight: 0,
            paragraphBoostSum: 0,
            sources: new Set(),
            sentenceIds: new Set(),
            roles: new Set(),
          };
          su.weight += 1;
          su.paragraphBoostSum += boost;
          su.sources.add(article.id);
          su.sentenceIds.add(sentId);
          su.roles.add(role);
          startUnigrams.set(s0, su);

          if (tokens.length >= 2 && tokens[1] !== ',') {
            const bgKey = `${tokens[0]} ${tokens[1]}`;
            const sb = startBigrams.get(bgKey) ?? {
              weight: 0,
              paragraphBoostSum: 0,
              sources: new Set(),
              sentenceIds: new Set(),
              roles: new Set(),
            };
            sb.weight += 1;
            sb.paragraphBoostSum += boost;
            sb.sources.add(article.id);
            sb.sentenceIds.add(sentId);
            sb.roles.add(role);
            startBigrams.set(bgKey, sb);
          }
        }

        for (const w of wordOnly) {
          nodeFreq.set(w, (nodeFreq.get(w) || 0) + 1);
          let ns = nodeSources.get(w);
          if (!ns) {
            ns = new Set();
            nodeSources.set(w, ns);
          }
          ns.add(article.id);
        }

        for (let i = 0; i < tokens.length - 1; i++) {
          const e = getOrCreateEdge(bigram, tokens[i], tokens[i + 1]);
          e.weight += 1;
          e.paragraphBoostSum += boost;
          e.sources.add(article.id);
          e.sentenceIds.add(sentId);
          e.roles.add(role);
        }
        const endBi = getOrCreateEdge(bigram, tokens[tokens.length - 1], END_TOKEN);
        endBi.weight += 1;
        endBi.paragraphBoostSum += boost;
        endBi.sources.add(article.id);
        endBi.sentenceIds.add(sentId);
        endBi.roles.add(role);

        for (let i = 0; i < tokens.length - 2; i++) {
          const e = getOrCreateEdge(trigram, `${tokens[i]} ${tokens[i + 1]}`, tokens[i + 2]);
          e.weight += 1;
          e.paragraphBoostSum += boost;
          e.sources.add(article.id);
          e.sentenceIds.add(sentId);
          e.roles.add(role);
        }
        if (tokens.length >= 2) {
          const endTri = getOrCreateEdge(
            trigram,
            `${tokens[tokens.length - 2]} ${tokens[tokens.length - 1]}`,
            END_TOKEN,
          );
          endTri.weight += 1;
          endTri.paragraphBoostSum += boost;
          endTri.sources.add(article.id);
          endTri.sentenceIds.add(sentId);
          endTri.roles.add(role);
        }

        for (let i = 0; i < tokens.length - 3; i++) {
          const e = getOrCreateEdge(
            fourgram,
            `${tokens[i]} ${tokens[i + 1]} ${tokens[i + 2]}`,
            tokens[i + 3],
          );
          e.weight += 1;
          e.paragraphBoostSum += boost;
          e.sources.add(article.id);
          e.sentenceIds.add(sentId);
          e.roles.add(role);
        }
        if (tokens.length >= 3) {
          const end4 = getOrCreateEdge(
            fourgram,
            `${tokens[tokens.length - 3]} ${tokens[tokens.length - 2]} ${tokens[tokens.length - 1]}`,
            END_TOKEN,
          );
          end4.weight += 1;
          end4.paragraphBoostSum += boost;
          end4.sources.add(article.id);
          end4.sentenceIds.add(sentId);
          end4.roles.add(role);
        }
      }
    });

    articleTokenSeqs.push({
      shortLabel: article.id,
      flatSet: ` ${flatTokens.join(' ')} `,
    });
  }

  const totalSents = Math.max(1, sentenceMetas.length);
  const idfMap = new Map<string, number>();
  for (const [word, df] of docFreq.entries()) {
    idfMap.set(word, Math.log(1 + totalSents / (1 + df)));
  }

  const allIdfs = Array.from(idfMap.values()).sort((a, b) => a - b);
  const weakBridgeThreshold =
    allIdfs.length > 0 ? allIdfs[Math.floor(allIdfs.length * 0.2)] : 0;

  for (const meta of sentenceMetas) {
    const tf = new Map<string, number>();
    for (const tok of meta.tokens) {
      if (tok === ',' || EN_STOPWORDS.has(tok) || tok.length < 3) continue;
      tf.set(tok, (tf.get(tok) || 0) + 1);
    }
    let normSq = 0;
    for (const [w, count] of tf.entries()) {
      const val = count * (idfMap.get(w) || 0);
      meta.tfidf.set(w, val);
      normSq += val * val;
    }
    meta.tfidfNorm = Math.sqrt(normSq);
  }

  let uniqueBigramEdges = 0;
  for (const b of bigram.values()) uniqueBigramEdges += b.size;
  let bridgeNodesCount = 0;
  for (const s of nodeSources.values()) {
    if (s.size >= 2) bridgeNodesCount++;
  }

  return {
    activeArticles: articles,
    articleTokenSeqs,
    sentenceMetas,
    bigram,
    trigram,
    fourgram,
    nodeSources,
    nodeFreq,
    idfMap,
    weakBridgeThreshold,
    startUnigrams,
    startBigrams,
    totalParagraphs,
    relevantParagraphs,
    totalSentencesParsed,
    keptEnglishSentences,
    removedIndonesianSentences,
    removedIndonesianWords,
    removedSamples,
    totalTokens,
    uniqueBigramEdges,
    bridgeNodesCount,
  };
}

function isAutoWeakBridge(word: string, corpus: ParsedCorpus): boolean {
  if (EN_STOPWORDS.has(word)) return true;
  const tags = getPosTags(word);
  if (
    tags.has('Determiner') ||
    tags.has('Preposition') ||
    tags.has('Conjunction') ||
    tags.has('Pronoun')
  ) {
    return true;
  }
  const idf = corpus.idfMap.get(word);
  if (idf !== undefined && idf <= corpus.weakBridgeThreshold) return true;
  return false;
}

function computeTfIdfSimilarity(
  corpus: ParsedCorpus,
  generatedContent: Set<string>,
  destSentIds: Set<number>,
  querySet: Set<string>,
): { cosine: number; overlapCount: number } {
  const qVec = new Map<string, number>();
  let qNormSq = 0;
  for (const w of generatedContent) {
    const idf = corpus.idfMap.get(w) || 0.5;
    qVec.set(w, idf);
    qNormSq += idf * idf;
  }
  for (const q of querySet) {
    if (!qVec.has(q)) {
      const idf = (corpus.idfMap.get(q) || 0.8) * 1.25;
      qVec.set(q, idf);
      qNormSq += idf * idf;
    }
  }
  const qNorm = Math.sqrt(qNormSq);

  let bestCos = 0;
  let bestOv = 0;
  let checked = 0;

  for (const id of destSentIds) {
    const meta = corpus.sentenceMetas[id];
    if (!meta) continue;
    let dot = 0;
    let ov = 0;
    for (const [w, val] of meta.tfidf.entries()) {
      const qv = qVec.get(w);
      if (qv !== undefined) {
        dot += val * qv;
        ov++;
      }
    }
    const cos = meta.tfidfNorm > 0 && qNorm > 0 ? dot / (meta.tfidfNorm * qNorm) : 0;
    if (cos > bestCos) bestCos = cos;
    if (ov > bestOv) bestOv = ov;
    if (++checked >= 5) break;
  }

  return { cosine: bestCos, overlapCount: bestOv };
}

function measureLongestVerbatim(
  words: string[],
  corpus: ParsedCorpus,
): { length: number; source: string | null; phrase: string } {
  const clean = words.filter((w) => w !== ',');
  if (clean.length === 0) return { length: 0, source: null, phrase: '' };
  let bestLen = 0;
  let bestSource: string | null = null;
  let bestPhrase = '';

  for (let i = 0; i < clean.length; i++) {
    for (let len = bestLen + 1; i + len <= clean.length; len++) {
      const candidate = ` ${clean.slice(i, i + len).join(' ')} `;
      let matched: string | null = null;
      for (const art of corpus.articleTokenSeqs) {
        if (art.flatSet.includes(candidate)) {
          matched = art.shortLabel;
          break;
        }
      }
      if (matched) {
        bestLen = len;
        bestSource = matched;
        bestPhrase = clean.slice(i, i + len).join(' ');
      } else {
        break;
      }
    }
  }
  return { length: bestLen, source: bestSource, phrase: bestPhrase };
}

function computeCoherenceScore(
  words: string[],
  endedNaturally: boolean,
  hasPredicate: boolean,
  weakJumpCount: number,
  backoffCount: number,
): number {
  const clean = words.filter((w) => w !== ',');
  if (clean.length === 0) return 0;
  let score = 0;
  if (endedNaturally) score += 26;
  if (isGoodEnglishEnding(clean)) score += 22;
  if (!isDependentOpenerWord(clean[0])) score += 18;
  if (hasPredicate) score += 22;
  if (weakJumpCount === 0) score += 12;

  score -= weakJumpCount * 10;
  score -= Math.min(20, backoffCount * 6);
  if (clean.length >= 10) score += 5;
  return Math.max(0, Math.min(100, Math.round(score)));
}

function buildSentenceOutput(
  rawTokens: string[],
  edgeInfos: Array<{ weight: number; sources: string[]; usedBackoff: boolean; role: ParagraphRole }>,
  score: number,
  endedNaturally: boolean,
  querySet: Set<string>,
  corpus: ParsedCorpus,
  weakJumpCount = 0,
): PortableSentenceOutput {
  const trimmed = [...rawTokens];
  const infos = [...edgeInfos];
  while (trimmed[trimmed.length - 1] === ',') {
    trimmed.pop();
    infos.pop();
  }

  const mergedWords: string[] = [];
  const mergedInfos: typeof infos = [];
  for (let i = 0; i < trimmed.length; i++) {
    if (trimmed[i] === ',') {
      if (mergedWords.length > 0) mergedWords[mergedWords.length - 1] += ',';
    } else {
      mergedWords.push(trimmed[i]);
      mergedInfos.push(infos[i] ?? { weight: 0, sources: [], usedBackoff: false, role: 'body' });
    }
  }

  const plainWords = mergedWords.map((w) => w.replace(/,$/, ''));
  const uniqueSourcesSet = new Set<string>();
  const queryHitsSet = new Set<string>();
  const roleCount: Record<ParagraphRole, number> = { intro: 0, body: 0, conclusion: 0 };
  let bridgeCount = 0;
  let jumpCount = 0;
  let backoffCount = 0;
  let activeLane: Set<string> | null = null;

  const tokens: PortableTokenTrace[] = mergedWords.map((displayWord, index) => {
    const clean = plainWords[index];
    const info = mergedInfos[index] ?? {
      weight: 0,
      sources: [],
      usedBackoff: false,
      role: 'body',
    };
    const isQueryMatch = querySet.has(clean);
    if (isQueryMatch) queryHitsSet.add(clean);
    if (info.usedBackoff) backoffCount++;
    roleCount[info.role]++;
    for (const s of info.sources) uniqueSourcesSet.add(s);

    let isJump = false;
    if (index === 0 || info.sources.length === 0) {
      if (info.sources.length > 0) activeLane = new Set(info.sources);
    } else if (!activeLane || activeLane.size === 0) {
      activeLane = new Set(info.sources);
    } else {
      const narrowed = new Set(info.sources.filter((s) => activeLane!.has(s)));
      if (narrowed.size === 0) {
        isJump = true;
        jumpCount++;
        activeLane = new Set(info.sources);
      } else {
        activeLane = narrowed;
      }
    }

    const isBridge = isJump || (index > 0 && info.sources.length >= 2);
    if (isBridge && index > 0) bridgeCount++;

    return {
      word: displayWord,
      index,
      edgeWeight: info.weight,
      sources: info.sources,
      isQueryMatch,
      isBridge,
      isJump,
      usedBackoff: info.usedBackoff,
    };
  });

  const verbatim = measureLongestVerbatim(plainWords, corpus);
  const noveltyPct =
    plainWords.length > 0
      ? Math.max(0, Math.min(100, Math.round((1 - verbatim.length / plainWords.length) * 100)))
      : 0;
  const hasPredicate = hasEnglishPredicate(plainWords);
  const coherenceScore = computeCoherenceScore(
    plainWords,
    endedNaturally,
    hasPredicate,
    weakJumpCount,
    backoffCount,
  );

  let dominantRole: ParagraphRole = 'body';
  if (roleCount.conclusion >= roleCount.body && roleCount.conclusion > roleCount.intro) {
    dominantRole = 'conclusion';
  } else if (roleCount.intro >= roleCount.body && roleCount.intro >= roleCount.conclusion) {
    dominantRole = 'intro';
  }

  return {
    text: formatEnglishSentence(
      plainWords.map((w, i) => (mergedWords[i].endsWith(',') ? w + ',' : w)),
    ),
    rawWords: plainWords,
    tokens,
    score: Number(score.toFixed(2)),
    coherenceScore,
    noveltyPct,
    jumpCount,
    bridgeCount,
    uniqueSources: Array.from(uniqueSourcesSet).sort((a, b) => {
      const na = parseInt(a.replace(/\D/g, ''), 10) || 0;
      const nb = parseInt(b.replace(/\D/g, ''), 10) || 0;
      return na - nb;
    }),
    longestVerbatimWords: verbatim.length,
    longestVerbatimSource: verbatim.source,
    longestVerbatimPhrase: verbatim.phrase,
    queryHits: Array.from(queryHitsSet),
    endedNaturally,
    hasPredicate,
    dominantRole,
    paragraphCount: new Set(tokens.flatMap((t) => t.sources)).size,
  };
}

function getEdgeDominantRole(stat: EdgeStat): ParagraphRole {
  if (stat.roles.has('conclusion')) return 'conclusion';
  if (stat.roles.has('intro')) return 'intro';
  return 'body';
}

function scoreOpening(
  w1: string,
  w2: string | null,
  stat: EdgeStat,
  querySet: Set<string>,
  corpus: ParsedCorpus,
  strictOpeners: boolean,
  paragraphAware: boolean,
): number {
  let score =
    (paragraphAware ? stat.paragraphBoostSum : stat.weight) * (1 + stat.sources.size * 0.85);
  let bestQueryOv = 0;
  for (const sId of stat.sentenceIds) {
    const meta = corpus.sentenceMetas[sId];
    if (!meta) continue;
    let ov = 0;
    for (const q of querySet) {
      if (meta.contentSet.has(q)) ov++;
    }
    if (ov > bestQueryOv) bestQueryOv = ov;
  }

  if (querySet.has(w1) || (w2 && querySet.has(w2))) score *= 3.2;
  else if (bestQueryOv >= 2) score *= 2.5;
  else if (bestQueryOv >= 1) score *= 1.7;
  else score *= 0.45;

  if (isDependentOpenerWord(w1)) score *= strictOpeners ? 0.08 : 0.3;
  return score;
}

function computeJaccard(a: string[], b: string[]): number {
  const sA = new Set(a.filter((w) => w !== ',' && !EN_STOPWORDS.has(w)));
  const sB = new Set(b.filter((w) => w !== ',' && !EN_STOPWORDS.has(w)));
  if (sA.size === 0 || sB.size === 0) return 0;
  let inter = 0;
  for (const w of sA) if (sB.has(w)) inter++;
  return inter / (sA.size + sB.size - inter);
}

function orderByParagraphFlow(sentences: PortableSentenceOutput[]): PortableSentenceOutput[] {
  const rank: Record<ParagraphRole, number> = { intro: 0, body: 1, conclusion: 2 };
  return [...sentences].sort((a, b) => {
    if (rank[a.dominantRole] !== rank[b.dominantRole]) {
      return rank[a.dominantRole] - rank[b.dominantRole];
    }
    return b.coherenceScore - a.coherenceScore || b.score - a.score;
  });
}

function selectDiverseEnglishSentences(
  pool: PortableSentenceOutput[],
  targetCount: number,
  paragraphAware: boolean,
  strictMode: boolean,
): PortableSentenceOutput[] {
  // targetCount <= 0 berarti TANPA BATAS: gabungkan semua kalimat unik yang koheren & tidak redundan
  const unlimited = targetCount <= 0;
  const maxAllowed = unlimited ? Number.MAX_SAFE_INTEGER : targetCount;
  const chosen: PortableSentenceOutput[] = [];
  const usedStarts = new Set<string>();

  // Saat mode tanpa batas & ketat, hanya pilih kalimat berkualitas tinggi (lengkap, bersih, koheren)
  const eligiblePool =
    unlimited && strictMode
      ? pool.filter(
          (c) =>
            c.endedNaturally &&
            c.hasPredicate &&
            c.coherenceScore >= 80 &&
            hasCleanOpeningClause(c.rawWords),
        )
      : pool;
  const basePool = eligiblePool.length > 0 ? eligiblePool : pool;

  // Utamakan sintesis lintas-sumber yang bersih secara tata bahasa dibanding salinan tunggal yang hampir identik
  const effectivePool =
    unlimited && strictMode
      ? [...basePool].sort((a, b) => {
          const aSynth = a.jumpCount >= 1 && a.coherenceScore >= 85 ? 1 : 0;
          const bSynth = b.jumpCount >= 1 && b.coherenceScore >= 85 ? 1 : 0;
          if (aSynth !== bSynth) return bSynth - aSynth;
          return b.score - a.score;
        })
      : basePool;

  // Tahap 1: jika paragraph-aware & target terbatas, pastikan keterwakilan intro -> body -> conclusion
  if (paragraphAware && !unlimited && maxAllowed >= 2) {
    for (const desiredRole of ['intro', 'body', 'conclusion'] as ParagraphRole[]) {
      if (chosen.length >= maxAllowed) break;
      const match = effectivePool.find((cand) => {
        if (cand.dominantRole !== desiredRole) return false;
        if (chosen.some((c) => c.text === cand.text)) return false;
        const startKey = cand.rawWords.slice(0, 3).join(' ');
        if (usedStarts.has(startKey)) return false;
        return !chosen.some((c) => computeJaccard(c.rawWords, cand.rawWords) > 0.44);
      });
      if (match) {
        chosen.push(match);
        usedStarts.add(match.rawWords.slice(0, 3).join(' '));
      }
    }
  }

  // Tahap 2: ambil semua kalimat unik yang tidak saling mengulang (tanpa memotong jumlah bila unlimited)
  const similarityCeiling = unlimited ? 0.42 : 0.46;
  for (const cand of effectivePool) {
    if (chosen.length >= maxAllowed) break;
    if (chosen.some((c) => c.text === cand.text)) continue;
    const startKey = cand.rawWords.slice(0, 3).join(' ');
    if (usedStarts.has(startKey)) continue;
    if (chosen.some((c) => computeJaccard(c.rawWords, cand.rawWords) > similarityCeiling)) continue;
    chosen.push(cand);
    usedStarts.add(startKey);
  }

  // Tahap 3: fallback hanya saat user meminta target kalimat tertentu namun kurang dari kuota
  if (!unlimited && chosen.length < maxAllowed) {
    for (const cand of effectivePool) {
      if (chosen.length >= maxAllowed) break;
      if (chosen.some((c) => c.text === cand.text)) continue;
      if (chosen.some((c) => computeJaccard(c.rawWords, cand.rawWords) > 0.72)) continue;
      chosen.push(cand);
    }
  }

  return orderByParagraphFlow(chosen);
}

// ============================================================================
// 5. Mesin Bigram, Trigram Greedy, dan Trigram + Beam Search (4->3->2 Backoff)
// ============================================================================

function getEffectiveWordCap(maxWords: number): number {
  return maxWords > 0 ? maxWords : SAFETY_MAX_WORDS_PER_SENTENCE;
}

function runEnglishBigram(
  corpus: ParsedCorpus,
  config: PortableSynthesisConfig,
  querySet: Set<string>,
): PortableSentenceOutput[] {
  const strict = config.coherenceLevel !== 'creative';
  const wordCap = getEffectiveWordCap(config.maxWords);
  const startCap =
    config.sentenceCount <= 0
      ? Math.max(corpus.startUnigrams.size, 24)
      : Math.max(config.sentenceCount + 10, 12);

  const starts = Array.from(corpus.startUnigrams.entries())
    .filter(([w]) => corpus.bigram.has(w))
    .map(([w, stat]) => ({
      w,
      score: scoreOpening(w, null, stat, querySet, corpus, strict, config.paragraphAware),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, startCap)
    .map((x) => x.w);

  const pool: PortableSentenceOutput[] = [];

  for (const startWord of starts) {
    const tokens = [startWord];
    const startStat = corpus.startUnigrams.get(startWord)!;
    const edgeInfos = [
      {
        weight: corpus.nodeFreq.get(startWord) || 1,
        sources: Array.from(corpus.nodeSources.get(startWord) ?? []),
        usedBackoff: false,
        role: getEdgeDominantRole(startStat),
      },
    ];
    const visitedPairs = new Set<string>();
    const visitedContent = new Set<string>(EN_STOPWORDS.has(startWord) ? [] : [startWord]);
    let activeSentLane = new Set<number>(startStat.sentenceIds);
    let current = startWord;
    let totalScore = 0;
    let endedNaturally = false;
    let weakJumps = 0;

    while (tokens.filter((t) => t !== ',').length < wordCap) {
      const branches = corpus.bigram.get(current);
      if (!branches || branches.size === 0) break;
      const wordCount = tokens.filter((t) => t !== ',').length;

      const ranked = Array.from(branches.entries())
        .map(([nw, stat]) => {
          const isEnd = nw === END_TOKEN;
          const stays = [...stat.sentenceIds].some((id) => activeSentLane.has(id));
          let score =
            Math.log2(1 + (config.paragraphAware ? stat.paragraphBoostSum : stat.weight)) * 1.45 +
            stat.sources.size * 0.9;
          let isWeak = false;

          if (!isEnd && !stays && current !== ',') {
            if (isAutoWeakBridge(current, corpus)) {
              isWeak = true;
              score *= strict ? 0.14 : 0.45;
            }
            const sim = computeTfIdfSimilarity(corpus, visitedContent, stat.sentenceIds, querySet);
            score *= sim.overlapCount === 0 ? (strict ? 0.18 : 0.55) : 1 + sim.cosine * 1.8;
          }
          if (nw !== ',') {
            if (querySet.has(nw) && !visitedContent.has(nw)) score *= config.queryBonus;
            if (visitedPairs.has(`${current} ${nw}`)) score *= 0.01;
            if (visitedContent.has(nw) && !EN_STOPWORDS.has(nw)) score *= 0.12;
            if (nw === current) score *= 0.01;
          }
          if (isEnd) {
            if (isGoodEnglishEnding(tokens) && wordCount >= Math.max(config.minWords, 10)) {
              score *= wordCount >= 18 ? 4.8 : 2.6;
            } else {
              score *= 0.02;
            }
          }
          return { nw, stat, score, isWeak };
        })
        .sort((a, b) => b.score - a.score);

      const pick = ranked[0];
      if (!pick) break;
      if (pick.nw === END_TOKEN) {
        if (isGoodEnglishEnding(tokens) || wordCount >= wordCap - 2) {
          endedNaturally = true;
          break;
        }
        const alt = ranked.find((r) => r.nw !== END_TOKEN);
        if (!alt) break;
        tokens.push(alt.nw);
        edgeInfos.push({
          weight: alt.stat.weight,
          sources: Array.from(alt.stat.sources),
          usedBackoff: false,
          role: getEdgeDominantRole(alt.stat),
        });
        current = alt.nw;
        totalScore += alt.score;
        continue;
      }

      if (pick.isWeak) weakJumps++;
      const narrowed = new Set([...pick.stat.sentenceIds].filter((id) => activeSentLane.has(id)));
      activeSentLane = narrowed.size > 0 ? narrowed : new Set(pick.stat.sentenceIds);
      tokens.push(pick.nw);
      edgeInfos.push({
        weight: pick.stat.weight,
        sources: Array.from(pick.stat.sources),
        usedBackoff: false,
        role: getEdgeDominantRole(pick.stat),
      });
      visitedPairs.add(`${current} ${pick.nw}`);
      if (pick.nw !== ',' && !EN_STOPWORDS.has(pick.nw)) visitedContent.add(pick.nw);
      current = pick.nw;
      totalScore += pick.score;
    }

    if (tokens.filter((t) => t !== ',').length >= 6) {
      pool.push(
        buildSentenceOutput(tokens, edgeInfos, totalScore, endedNaturally, querySet, corpus, weakJumps),
      );
    }
  }

  pool.sort((a, b) => b.coherenceScore - a.coherenceScore || b.score - a.score);
  return selectDiverseEnglishSentences(
    pool,
    config.sentenceCount,
    config.paragraphAware,
    strict,
  );
}

function runEnglishTrigramGreedy(
  corpus: ParsedCorpus,
  config: PortableSynthesisConfig,
  querySet: Set<string>,
): PortableSentenceOutput[] {
  const strict = config.coherenceLevel !== 'creative';
  const wordCap = getEffectiveWordCap(config.maxWords);
  const startCap =
    config.sentenceCount <= 0
      ? Math.max(corpus.startBigrams.size, 32)
      : Math.max(config.sentenceCount + 12, 16);

  const starts = Array.from(corpus.startBigrams.entries())
    .map(([bg, stat]) => {
      const [w1, w2] = bg.split(' ');
      return {
        pair: [w1, w2] as [string, string],
        stat,
        score: scoreOpening(w1, w2, stat, querySet, corpus, strict, config.paragraphAware),
      };
    })
    .filter(
      (x) =>
        x.pair[0] &&
        x.pair[1] &&
        (corpus.trigram.has(`${x.pair[0]} ${x.pair[1]}`) || corpus.bigram.has(x.pair[1])),
    )
    .sort((a, b) => b.score - a.score)
    .slice(0, startCap);

  const pool: PortableSentenceOutput[] = [];

  for (const { pair: [w1, w2], stat: startStat } of starts) {
    const tokens = [w1, w2];
    const startBi = corpus.bigram.get(w1)?.get(w2);
    const edgeInfos = [
      {
        weight: corpus.nodeFreq.get(w1) || 1,
        sources: Array.from(corpus.nodeSources.get(w1) ?? []),
        usedBackoff: false,
        role: getEdgeDominantRole(startStat),
      },
      {
        weight: startBi?.weight || 1,
        sources: Array.from(startBi?.sources ?? []),
        usedBackoff: false,
        role: getEdgeDominantRole(startStat),
      },
    ];
    const visitedPairs = new Set<string>([`${w1} ${w2}`]);
    const visitedContent = new Set<string>([w1, w2].filter((w) => !EN_STOPWORDS.has(w)));
    let activeSentLane = new Set<number>(startStat.sentenceIds);
    let totalScore = 0;
    let endedNaturally = false;
    let weakJumps = 0;

    while (tokens.filter((t) => t !== ',').length < wordCap) {
      const len = tokens.length;
      const wordCount = tokens.filter((t) => t !== ',').length;
      const p1 = tokens[len - 2];
      const p2 = tokens[len - 1];
      const p3 = len >= 3 ? tokens[len - 3] : null;

      let branches = p3 ? corpus.fourgram.get(`${p3} ${p1} ${p2}`) : undefined;
      let matchOrder = branches && branches.size > 0 ? 3 : 2;
      let usedBackoff = false;
      if (!branches || branches.size === 0) {
        branches = corpus.trigram.get(`${p1} ${p2}`);
        matchOrder = branches && branches.size > 0 ? 2 : 1;
      }
      if (!branches || branches.size === 0) {
        branches = corpus.bigram.get(p2);
        usedBackoff = true;
        matchOrder = 1;
      }
      if (!branches || branches.size === 0) break;

      const bridgeWeak =
        matchOrder === 1
          ? isAutoWeakBridge(p2, corpus)
          : isAutoWeakBridge(p1, corpus) && isAutoWeakBridge(p2, corpus);

      const ranked = Array.from(branches.entries())
        .map(([nw, stat]) => {
          const isEnd = nw === END_TOKEN;
          const stays = [...stat.sentenceIds].some((id) => activeSentLane.has(id));
          let score =
            Math.log2(1 + (config.paragraphAware ? stat.paragraphBoostSum : stat.weight)) *
              (matchOrder === 3 ? 1.45 : matchOrder === 2 ? 1.2 : 0.7) +
            stat.sources.size * 0.9;
          let isWeak = false;

          if (!isEnd && !stays) {
            if (bridgeWeak) {
              isWeak = true;
              score *= strict ? 0.14 : 0.45;
            }
            const sim = computeTfIdfSimilarity(corpus, visitedContent, stat.sentenceIds, querySet);
            if (sim.overlapCount === 0 && strict) score *= 0.2;
            else score *= 1 + sim.cosine * 1.6;
          }
          if (querySet.has(nw) && !visitedContent.has(nw)) score *= config.queryBonus;
          if (visitedPairs.has(`${p2} ${nw}`)) score *= 0.01;
          if (nw !== ',' && visitedContent.has(nw) && !EN_STOPWORDS.has(nw)) score *= 0.15;
          if (isEnd) {
            if (isGoodEnglishEnding(tokens) && wordCount >= Math.max(config.minWords, 10)) {
              score *= wordCount >= 18 ? 4.8 : 2.5;
            } else {
              score *= 0.02;
            }
          }
          return { nw, stat, score, isWeak };
        })
        .sort((a, b) => b.score - a.score);

      const pick = ranked[0];
      if (!pick) break;
      if (pick.nw === END_TOKEN) {
        if (isGoodEnglishEnding(tokens) || wordCount >= wordCap - 2) {
          endedNaturally = true;
          break;
        }
        const alt = ranked.find((r) => r.nw !== END_TOKEN);
        if (!alt) break;
        tokens.push(alt.nw);
        edgeInfos.push({
          weight: alt.stat.weight,
          sources: Array.from(alt.stat.sources),
          usedBackoff,
          role: getEdgeDominantRole(alt.stat),
        });
        continue;
      }

      if (pick.isWeak) weakJumps++;
      const narrowed = new Set([...pick.stat.sentenceIds].filter((id) => activeSentLane.has(id)));
      activeSentLane = narrowed.size > 0 ? narrowed : new Set(pick.stat.sentenceIds);
      tokens.push(pick.nw);
      edgeInfos.push({
        weight: pick.stat.weight,
        sources: Array.from(pick.stat.sources),
        usedBackoff,
        role: getEdgeDominantRole(pick.stat),
      });
      visitedPairs.add(`${p2} ${pick.nw}`);
      if (pick.nw !== ',' && !EN_STOPWORDS.has(pick.nw)) visitedContent.add(pick.nw);
      totalScore += pick.score;
    }

    if (tokens.filter((t) => t !== ',').length >= 6) {
      pool.push(
        buildSentenceOutput(tokens, edgeInfos, totalScore, endedNaturally, querySet, corpus, weakJumps),
      );
    }
  }

  pool.sort((a, b) => b.coherenceScore - a.coherenceScore || b.score - a.score);
  return selectDiverseEnglishSentences(
    pool,
    config.sentenceCount,
    config.paragraphAware,
    strict,
  );
}

interface BeamState {
  tokens: string[];
  edgeInfos: Array<{ weight: number; sources: string[]; usedBackoff: boolean; role: ParagraphRole }>;
  visitedPairs: Set<string>;
  visitedContent: Set<string>;
  queryHits: Set<string>;
  uniqueSources: Set<string>;
  activeSentLane: Set<number>;
  weightScore: number;
  queryScore: number;
  bridgeBonus: number;
  jumpCount: number;
  weakJumpCount: number;
  backoffCount: number;
  endedNaturally: boolean;
  totalScore: number;
}

interface StartEntry {
  pair: [string, string];
  stat: EdgeStat;
  role: ParagraphRole;
  score: number;
}

/**
 * Jalankan satu putaran Beam Search penuh hingga seluruh jalur mencapai <END>
 * alami (tidak ada pemotongan paksa jumlah kata bila `maxWords === 0`).
 */
function runBeamSearchForStarts(
  selectedStarts: StartEntry[],
  corpus: ParsedCorpus,
  config: PortableSynthesisConfig,
  querySet: Set<string>,
  beamWidth: number,
  wordCap: number,
): BeamState[] {
  const strict = config.coherenceLevel === 'strict';
  const balanced = config.coherenceLevel === 'balanced';
  if (selectedStarts.length === 0) return [];

  let beams: BeamState[] = selectedStarts.map(({ pair: [w1, w2], stat: startStat }) => {
    const startBi = corpus.bigram.get(w1)?.get(w2);
    const s1 = Array.from(corpus.nodeSources.get(w1) ?? []);
    const s2 = Array.from(startBi?.sources ?? corpus.nodeSources.get(w2) ?? []);
    const qHits = new Set<string>();
    if (querySet.has(w1)) qHits.add(w1);
    if (querySet.has(w2)) qHits.add(w2);
    const uSrc = new Set<string>([...s1, ...s2]);
    const wScore =
      (config.paragraphAware ? startStat.paragraphBoostSum : startStat.weight) *
      (1 + Math.max(0, uSrc.size - 1) * 0.45);
    const qScore = qHits.size * (config.queryBonus * 1.4);
    const openAdj = isDependentOpenerWord(w1) ? (strict ? -8 : balanced ? -3.5 : 0) : 1.5;

    return {
      tokens: [w1, w2],
      edgeInfos: [
        {
          weight: corpus.nodeFreq.get(w1) || 1,
          sources: s1,
          usedBackoff: false,
          role: getEdgeDominantRole(startStat),
        },
        {
          weight: startBi?.weight || 1,
          sources: s2,
          usedBackoff: false,
          role: getEdgeDominantRole(startStat),
        },
      ],
      visitedPairs: new Set([`${w1} ${w2}`]),
      visitedContent: new Set([w1, w2].filter((w) => !EN_STOPWORDS.has(w))),
      queryHits: qHits,
      uniqueSources: uSrc,
      activeSentLane: new Set(startStat.sentenceIds),
      weightScore: wScore,
      queryScore: qScore,
      bridgeBonus: openAdj,
      jumpCount: 0,
      weakJumpCount: 0,
      backoffCount: 0,
      endedNaturally: false,
      totalScore: wScore + qScore + openAdj,
    };
  });

  const finished: BeamState[] = [];

  for (let step = 0; step < wordCap + 2; step++) {
    const nextBeams: BeamState[] = [];

    for (const beam of beams) {
      const wordCount = beam.tokens.filter((t) => t !== ',').length;
      if (beam.endedNaturally || wordCount >= wordCap) {
        finished.push(beam);
        continue;
      }

      const len = beam.tokens.length;
      const p1 = beam.tokens[len - 2];
      const p2 = beam.tokens[len - 1];
      const p3 = len >= 3 ? beam.tokens[len - 3] : null;

      const merged = new Map<string, { stat: EdgeStat; matchOrder: number; usedBackoff: boolean }>();
      if (p3) {
        const g4 = corpus.fourgram.get(`${p3} ${p1} ${p2}`);
        if (g4) {
          for (const [nw, stat] of g4.entries()) {
            merged.set(nw, { stat, matchOrder: 3, usedBackoff: false });
          }
        }
      }
      const g3 = corpus.trigram.get(`${p1} ${p2}`);
      if (g3) {
        for (const [nw, stat] of g3.entries()) {
          if (!merged.has(nw)) merged.set(nw, { stat, matchOrder: 2, usedBackoff: false });
        }
      }
      if (merged.size === 0) {
        const g2 = corpus.bigram.get(p2);
        if (g2) {
          for (const [nw, stat] of g2.entries()) {
            merged.set(nw, { stat, matchOrder: 1, usedBackoff: true });
          }
        }
      }
      if (merged.size === 0) {
        finished.push(beam);
        continue;
      }

      const prevSources = beam.edgeInfos[beam.edgeInfos.length - 1]?.sources ?? [];
      const bridgeWeak = isAutoWeakBridge(p1, corpus) && isAutoWeakBridge(p2, corpus);

      const topEntries = Array.from(merged.entries())
        .sort((a, b) => {
          const sa =
            (config.paragraphAware ? a[1].stat.paragraphBoostSum : a[1].stat.weight) *
              (a[1].matchOrder === 3 ? 1.35 : 1) +
            a[1].stat.sources.size * 1.1;
          const sb =
            (config.paragraphAware ? b[1].stat.paragraphBoostSum : b[1].stat.weight) *
              (b[1].matchOrder === 3 ? 1.35 : 1) +
            b[1].stat.sources.size * 1.1;
          return sb - sa;
        })
        .slice(0, Math.max(beamWidth, 8));

      for (const [nw, cand] of topEntries) {
        const { stat, matchOrder, usedBackoff } = cand;

        if (nw === END_TOKEN) {
          if (wordCount >= Math.max(8, config.minWords - 2) && isGoodEnglishEnding(beam.tokens)) {
            finished.push({ ...beam, endedNaturally: true, totalScore: beam.totalScore + 4.5 });
          } else if (!strict && wordCount >= config.minWords) {
            finished.push({ ...beam, endedNaturally: true, totalScore: beam.totalScore + 0.5 });
          }
          continue;
        }

        const nextPair = `${p2} ${nw}`;
        if (beam.visitedPairs.has(nextPair)) continue;

        const isRepeated = nw !== ',' && !EN_STOPWORDS.has(nw) && beam.visitedContent.has(nw);
        const staysInSent = [...stat.sentenceIds].some((id) => beam.activeSentLane.has(id));
        if (isRepeated && !staysInSent && wordCount < 24) continue;

        const nextSources = Array.from(stat.sources);
        const isJump =
          !staysInSent && prevSources.length > 0 && !prevSources.some((s) => nextSources.includes(s));

        let isWeak = false;
        let ctxBonus = 0;

        if (!staysInSent) {
          if (matchOrder === 1 && isAutoWeakBridge(p2, corpus)) {
            isWeak = true;
            if (strict) continue;
          } else if (bridgeWeak && matchOrder <= 2) {
            isWeak = true;
            if (strict) continue;
          }
          if (strict && (nw === ',' || p2 === ',' || isClauseConnector(p2))) {
            continue;
          }
          if (strict) {
            const nwIsVerb = isFiniteVerbToken(nw);
            const recentWindow = beam.tokens.slice(Math.max(0, len - 6));
            const recentHasPrepBeforeBridge = recentWindow
              .slice(0, -1)
              .some((t) => getPosTags(t).has('Preposition'));
            if (nwIsVerb && isPrepositionOrDeterminer(p1) && !isClauseConnector(p2)) {
              continue;
            }
            if (
              nwIsVerb &&
              recentHasPrepBeforeBridge &&
              !recentWindow.slice(-3).some((t) => isClauseConnector(t))
            ) {
              continue;
            }
            const recentHasVerb = beam.tokens
              .slice(Math.max(0, len - 5))
              .some((t) => isFiniteVerbToken(t));
            const recentHasConnector = beam.tokens
              .slice(Math.max(0, len - 3))
              .some((t) => isClauseConnector(t));
            if (matchOrder <= 2 && recentHasVerb && nwIsVerb && !recentHasConnector) {
              continue;
            }
            const bridgeTokens =
              matchOrder === 3 && p3 ? [p3, p1, p2] : matchOrder === 2 ? [p1, p2] : [p2];
            const destCandidates = Array.from(stat.sentenceIds).slice(0, 4);
            let roleClash = false;
            for (const dId of destCandidates) {
              const destMeta = corpus.sentenceMetas[dId];
              if (destMeta && isSyntacticallyIncompatibleJump(beam.tokens, bridgeTokens, destMeta)) {
                roleClash = true;
                break;
              }
            }
            if (roleClash) continue;
          }

          const sim = computeTfIdfSimilarity(corpus, beam.visitedContent, stat.sentenceIds, querySet);
          if (strict && (sim.overlapCount === 0 || sim.cosine < 0.16)) {
            continue;
          }
          ctxBonus = Math.min(3.2, sim.cosine * 4.8);
        }

        const rawW = config.paragraphAware ? stat.paragraphBoostSum : stat.weight;
        const stepWeight =
          Math.log2(1 + rawW) * (matchOrder === 3 ? 1.38 : matchOrder === 2 ? 1.18 : 0.65) +
          Math.max(0, stat.sources.size - 1) * 0.78;
        const stepQuery =
          querySet.has(nw) && !beam.queryHits.has(nw)
            ? config.queryBonus * 1.9
            : querySet.has(nw)
              ? config.queryBonus * 0.35
              : 0;

        const validBridge = !staysInSent && !isWeak;
        const newSrcBonus =
          validBridge && nextSources.some((s) => !beam.uniqueSources.has(s)) ? 1.35 : 0;
        const stepBridge =
          ctxBonus +
          newSrcBonus +
          (validBridge && matchOrder >= 2 ? 1.2 : 0) -
          (isWeak ? (balanced ? 3.2 : 1.0) : 0) -
          (usedBackoff ? 1.4 : 0) -
          (isRepeated ? 2.5 : 0);

        const nextTokens = [...beam.tokens, nw];
        const nextEdgeInfos = [
          ...beam.edgeInfos,
          { weight: stat.weight, sources: nextSources, usedBackoff, role: getEdgeDominantRole(stat) },
        ];
        const nextVisitedPairs = new Set(beam.visitedPairs);
        nextVisitedPairs.add(nextPair);
        const nextVisitedContent = new Set(beam.visitedContent);
        if (nw !== ',' && !EN_STOPWORDS.has(nw)) nextVisitedContent.add(nw);
        const nextQueryHits = new Set(beam.queryHits);
        if (querySet.has(nw)) nextQueryHits.add(nw);
        const nextUniqueSources = new Set(beam.uniqueSources);
        for (const s of nextSources) nextUniqueSources.add(s);

        const narrowed = new Set([...stat.sentenceIds].filter((id) => beam.activeSentLane.has(id)));
        const nextActiveSentLane = narrowed.size > 0 ? narrowed : new Set(stat.sentenceIds);

        const weightScore = beam.weightScore + stepWeight;
        const queryScore = beam.queryScore + stepQuery;
        const bridgeBonus = beam.bridgeBonus + stepBridge;
        const nextWC = wordCount + (nw === ',' ? 0 : 1);
        const lenNorm = Math.pow(Math.max(4, nextWC) / 12, 0.34);
        const totalScore = (weightScore + queryScore + bridgeBonus) / lenNorm;

        nextBeams.push({
          tokens: nextTokens,
          edgeInfos: nextEdgeInfos,
          visitedPairs: nextVisitedPairs,
          visitedContent: nextVisitedContent,
          queryHits: nextQueryHits,
          uniqueSources: nextUniqueSources,
          activeSentLane: nextActiveSentLane,
          weightScore,
          queryScore,
          bridgeBonus,
          jumpCount: beam.jumpCount + (isJump ? 1 : 0),
          weakJumpCount: beam.weakJumpCount + (isWeak ? 1 : 0),
          backoffCount: beam.backoffCount + (usedBackoff ? 1 : 0),
          endedNaturally: false,
          totalScore,
        });
      }
    }

    if (nextBeams.length === 0) break;

    nextBeams.sort((a, b) => b.totalScore - a.totalScore);
    const diverse: BeamState[] = [];
    const overflow: BeamState[] = [];
    const prefixCounts = new Map<string, number>();
    const maxPerPrefix = Math.max(2, Math.ceil(beamWidth / 2));

    for (const c of nextBeams) {
      if (diverse.length >= beamWidth) break;
      const pref = `${c.tokens[0]} ${c.tokens[1]}`;
      const used = prefixCounts.get(pref) || 0;
      if (used < maxPerPrefix) {
        diverse.push(c);
        prefixCounts.set(pref, used + 1);
      } else {
        overflow.push(c);
      }
    }
    for (const extra of overflow) {
      if (diverse.length >= beamWidth) break;
      diverse.push(extra);
    }
    beams = diverse;
  }

  return [...finished, ...beams];
}

function runEnglishTrigramBeam(
  corpus: ParsedCorpus,
  config: PortableSynthesisConfig,
  querySet: Set<string>,
): { sentences: PortableSentenceOutput[]; candidates: PortableBeamCandidate[] } {
  const strict = config.coherenceLevel === 'strict';
  const balanced = config.coherenceLevel === 'balanced';
  const beamWidth = Math.max(3, Math.min(24, config.beamWidth));
  const wordCap = getEffectiveWordCap(config.maxWords);

  const allStarts: StartEntry[] = Array.from(corpus.startBigrams.entries())
    .map(([bg, stat]) => {
      const [w1, w2] = bg.split(' ');
      return {
        pair: [w1, w2] as [string, string],
        stat,
        role: getEdgeDominantRole(stat),
        score: scoreOpening(w1, w2, stat, querySet, corpus, strict || balanced, config.paragraphAware),
      };
    })
    .filter(
      (x) =>
        x.pair[0] &&
        x.pair[1] &&
        (corpus.trigram.has(`${x.pair[0]} ${x.pair[1]}`) || corpus.bigram.has(x.pair[1])),
    )
    .sort((a, b) => b.score - a.score);

  if (allStarts.length === 0) return { sentences: [], candidates: [] };

  // Jalankan Beam Search terpisah untuk tiap peran paragraf (intro, body, conclusion)
  // agar kalimat isi & simpulan TIDAK tersingkir oleh pembuka, dan semua ide tergali maksimal.
  const collectedStates: BeamState[] = [];
  if (config.paragraphAware && config.sentenceCount <= 0) {
    for (const role of ['intro', 'body', 'conclusion'] as ParagraphRole[]) {
      const roleStarts = allStarts.filter((s) => s.role === role);
      if (roleStarts.length === 0) continue;
      // Proses semua kalimat pembuka bersih secara bergelombang (batch) agar cakupan 100% tanpa melambat
      const batchSize = Math.max(beamWidth, 12);
      for (let i = 0; i < roleStarts.length; i += batchSize) {
        const batch = roleStarts.slice(i, i + batchSize);
        const batchStates = runBeamSearchForStarts(
          batch,
          corpus,
          config,
          querySet,
          beamWidth,
          wordCap,
        );
        collectedStates.push(...batchStates);
      }
    }
  } else {
    const startCap = Math.max(beamWidth + 8, 20);
    const selectedStarts: StartEntry[] = [];
    const seenOpenings = new Set<string>();
    for (const item of allStarts) {
      if (selectedStarts.length >= startCap) break;
      const key = `${item.pair[0]} ${item.pair[1]}`;
      if (seenOpenings.has(key)) continue;
      seenOpenings.add(key);
      selectedStarts.push(item);
    }
    collectedStates.push(
      ...runBeamSearchForStarts(selectedStarts, corpus, config, querySet, beamWidth, wordCap),
    );
  }

  // Utamakan kalimat yang benar-benar tuntas (<END>) dan punya pembuka bersih
  const completeOnly = collectedStates.filter(
    (b) =>
      b.tokens.filter((t) => t !== ',').length >= 7 &&
      (!strict || (b.endedNaturally && hasCleanOpeningClause(b.tokens))),
  );
  const minNeeded = config.sentenceCount > 0 ? config.sentenceCount : 1;
  const rawPool =
    completeOnly.length >= minNeeded
      ? completeOnly
      : collectedStates.filter((b) => b.tokens.filter((t) => t !== ',').length >= 7);
  if (rawPool.length === 0) return { sentences: [], candidates: [] };

  const reranked = rawPool
    .map((state) => {
      const built = buildSentenceOutput(
        state.tokens,
        state.edgeInfos,
        state.totalScore,
        state.endedNaturally,
        querySet,
        corpus,
        state.weakJumpCount,
      );
      const cleanLen = built.rawWords.length;
      const copyRatio = built.longestVerbatimWords / Math.max(1, cleanLen);
      const cleanOpen = hasCleanOpeningClause(built.rawWords);
      const grammar = inspectEnglishSentenceGrammar(built.text);
      const grammarBad = grammar.hasCommaSplice || grammar.hasRunOnSplice;

      const fluencyBoost = (built.coherenceScore / 100) * (strict ? 13.5 : balanced ? 7.5 : 3);
      const openerPenalty = cleanOpen ? 0 : strict ? 18 : 6;
      const predicatePenalty = built.hasPredicate ? 0 : strict ? 12 : 4;
      const endPenalty =
        isGoodEnglishEnding(built.rawWords) && built.endedNaturally ? 0 : strict ? 16 : 5;
      const splicePenalty = grammarBad ? (strict ? 24 : 9) : 0;
      const synthBonus =
        !grammarBad &&
        built.jumpCount >= 1 &&
        state.weakJumpCount === 0 &&
        built.coherenceScore >= 85 &&
        cleanOpen
          ? 11.0 + Math.min(2, built.jumpCount) * 1.8
          : 0;
      const noveltyPenalty =
        built.longestVerbatimWords >= cleanLen && cleanLen >= 10 ? 5.0 : copyRatio * 2.4;

      const finalScore =
        state.totalScore +
        fluencyBoost +
        synthBonus -
        openerPenalty -
        predicatePenalty -
        endPenalty -
        splicePenalty -
        noveltyPenalty;
      return { state, built, noveltyPenalty, finalScore, grammarBad };
    })
    .sort((a, b) => b.finalScore - a.finalScore);

  const uniquePool: typeof reranked = [];
  const seen = new Set<string>();
  const uniqueCap = config.sentenceCount <= 0 ? 120 : 24;
  for (const item of reranked) {
    if (seen.has(item.built.text)) continue;
    if (strict && item.grammarBad) continue;
    seen.add(item.built.text);
    uniquePool.push(item);
    if (uniquePool.length >= uniqueCap) break;
  }

  // Fallback jika semua kandidat ter-flag oleh pemeriksa ketat
  if (uniquePool.length === 0) {
    for (const item of reranked) {
      if (seen.has(item.built.text)) continue;
      seen.add(item.built.text);
      uniquePool.push(item);
      if (uniquePool.length >= uniqueCap) break;
    }
  }

  const candidates: PortableBeamCandidate[] = uniquePool.slice(0, 12).map((item, idx) => ({
    rank: idx + 1,
    text: item.built.text,
    words: item.built.rawWords,
    totalScore: Number(item.finalScore.toFixed(2)),
    weightScore: Number(item.state.weightScore.toFixed(2)),
    queryScore: Number(item.state.queryScore.toFixed(2)),
    bridgeBonus: Number(item.state.bridgeBonus.toFixed(2)),
    noveltyPenalty: Number(item.noveltyPenalty.toFixed(2)),
    uniqueSourceCount: item.built.uniqueSources.length,
    jumpCount: item.built.jumpCount,
    longestVerbatimWords: item.built.longestVerbatimWords,
    dominantRole: item.built.dominantRole,
  }));

  const sentences = selectDiverseEnglishSentences(
    uniquePool.map((x) => ({ ...x.built, score: Number(x.finalScore.toFixed(2)) })),
    config.sentenceCount,
    config.paragraphAware,
    strict,
  );

  return { sentences, candidates };
}

// ============================================================================
// 6. Fungsi Utama Zero-Config Siap Pakai (Langsung Terima Tanpa Settingan!)
// ============================================================================

/**
 * Fungsi utama tanpa konfigurasi apa pun.
 * Langsung memakai mesin terbaik: Trigram + Beam (K=16, 4->3->2 Backoff),
 * tanpa batas jumlah kata/kalimat, pembersih Bahasa Indonesia otomatis,
 * pengaman tata bahasa Inggris `compromise`, dan urutan intro -> body -> conclusion.
 */
export function synthesize(
  articles: PortableArticleInput[],
  query: string,
): PortableSynthesisOutput {
  return synthesizeArticles(articles, query);
}

/**
 * Versi internal/lanjutan dengan opsi opsional (dipakai juga oleh tab Bandingkan).
 * Memanggil tanpa parameter ke-3 identik dengan `synthesize(articles, query)`.
 */
export function synthesizeArticles(
  articles: PortableArticleInput[],
  query: string,
  partialConfig: Partial<PortableSynthesisConfig> = {},
): PortableSynthesisOutput {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const config: PortableSynthesisConfig = { ...DEFAULT_SYNTHESIS_CONFIG, ...partialConfig };
  const active = articles.filter((a) => a.text && a.text.trim().length > 0);
  const querySet = new Set(tokenizeEnglishQuery(query));
  const corpus = buildEnglishCorpus(active, querySet, config);

  let sentences: PortableSentenceOutput[] = [];
  let beamCandidates: PortableBeamCandidate[] = [];
  let warning: string | undefined;

  if (active.length === 0) {
    warning = 'Aktifkan minimal satu artikel untuk membangun graf kata bahasa Inggris.';
  } else if (corpus.keptEnglishSentences === 0) {
    warning = config.stripIndonesian
      ? 'Semua kalimat terdeteksi bahasa Indonesia oleh franc-min dan otomatis dihapus. Masukkan artikel berbahasa Inggris.'
      : 'Teks artikel terlalu pendek. Pastikan ada kalimat dengan minimal 5 kata.';
  } else if (config.algorithm === 'bigram') {
    sentences = runEnglishBigram(corpus, config, querySet);
  } else if (config.algorithm === 'trigram_greedy') {
    sentences = runEnglishTrigramGreedy(corpus, config, querySet);
  } else {
    const res = runEnglishTrigramBeam(corpus, config, querySet);
    sentences = res.sentences;
    beamCandidates = res.candidates;
  }

  if (!warning && sentences.length === 0) {
    warning =
      'Tidak cukup jalur koheren untuk query ini. Coba kurangi kata kunci atau tambah artikel berbahasa Inggris.';
  }

  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();

  return {
    algorithm: config.algorithm,
    summary: sentences.map((s) => s.text).join(' '),
    sentences,
    beamCandidates,
    removedSamples: corpus.removedSamples,
    stats: {
      activeSourceCount: active.length,
      totalParagraphsParsed: corpus.totalParagraphs,
      relevantParagraphsCount: corpus.relevantParagraphs,
      totalSentencesParsed: corpus.totalSentencesParsed,
      keptEnglishSentences: corpus.keptEnglishSentences,
      removedIndonesianSentences: corpus.removedIndonesianSentences,
      removedIndonesianWords: corpus.removedIndonesianWords,
      totalTokensParsed: corpus.totalTokens,
      uniqueNodes: corpus.nodeFreq.size,
      uniqueBigramEdges: corpus.uniqueBigramEdges,
      uniqueTrigramKeys: corpus.trigram.size,
      uniqueFourgramKeys: corpus.fourgram.size,
      bridgeNodesCount: corpus.bridgeNodesCount,
      executionMs: Number((t1 - t0).toFixed(2)),
    },
    warning,
  };
}
