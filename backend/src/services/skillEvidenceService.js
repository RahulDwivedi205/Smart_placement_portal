const SKILL_ALIASES = {
  'node.js': ['node.js', 'nodejs', 'node js'],
  'mongodb': ['mongodb', 'mongo db', 'mongo'],
  'docker': ['docker', 'dockerfile'],
  'javascript': ['javascript', 'js', 'ecmascript'],
  'typescript': ['typescript', 'ts'],
  'java': ['java'],
  'python': ['python', 'py'],
  'react': ['react', 'reactjs', 'react.js'],
  'express': ['express', 'expressjs', 'express.js'],
  'sql': ['sql', 'postgresql', 'postgres', 'mysql'],
  'git': ['git'],
  'aws': ['aws', 'amazon web services'],
  'kubernetes': ['kubernetes', 'k8s'],
  'c++': ['c++', 'cpp']
};

const NEGATION_CUES = [
  'no ',
  'not ',
  'without ',
  'never ',
  'lack ',
  'lacks ',
  'lacking ',
  'no experience',
  'haven\'t ',
  'havent ',
  'don\'t ',
  'dont ',
  'zero '
];

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function getAliasesForSkill(skill) {
  const normalized = skill.trim().toLowerCase();
  for (const [canonical, aliases] of Object.entries(SKILL_ALIASES)) {
    if (canonical === normalized || aliases.includes(normalized)) {
      return Array.from(new Set([normalized, canonical, ...aliases]));
    }
  }
  return [normalized];
}

/**
 * Split resume text into page-annotated sentences.
 * Pages can be delimited by form feed (\f) or "[Page N]" markers; defaults to page 1.
 */
function splitIntoSentences(text) {
  if (!text || typeof text !== 'string') return [];

  const pages = text.split(/\f|\[Page\s+\d+\]/i);
  const sentences = [];

  pages.forEach((pageContent, idx) => {
    const pageNumber = idx + 1;
    const rawParts = pageContent
      .split(/(?<=[.!?])\s+|\n+/)
      .map((s) => s.trim())
      .filter(Boolean);

    for (const sentence of rawParts) {
      sentences.push({ page: pageNumber, sentence });
    }
  });

  return sentences;
}

function buildWholeTermRegex(term) {
  const escaped = escapeRegex(term);
  // Allow sentence-ending punctuation (e.g. "MongoDB.") while keeping Java distinct from JavaScript
  return new RegExp(`(?<![a-z0-9_+])${escaped}(?![a-z0-9_+]|\\.[a-z0-9_])`, 'i');
}

function hasNegationBeforeTerm(sentence, term) {
  const lower = sentence.toLowerCase();
  const match = buildWholeTermRegex(term).exec(lower);
  if (!match) return false;

  const prefix = lower.slice(Math.max(0, match.index - 35), match.index);
  return NEGATION_CUES.some((cue) => prefix.includes(cue));
}

class SkillEvidenceService {
  /**
   * Extract sentence-level evidence for each distinct required skill.
   * Priority 05: Never returns hardcoded 70/85; returns exact counts like "2 of 3" or "No skills specified".
   */
  static extractEvidence(resumeText = '', requiredSkills = [], studentSkills = []) {
    const distinctSkills = [];
    const seen = new Set();

    for (const rawSkill of requiredSkills || []) {
      const trimmed = String(rawSkill || '').trim();
      if (!trimmed) continue;
      const key = trimmed.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        distinctSkills.push(trimmed);
      }
    }

    if (distinctSkills.length === 0) {
      return {
        items: [],
        matchedCount: 0,
        totalRequired: 0,
        label: 'No skills specified',
        score: 0
      };
    }

    const sentences = splitIntoSentences(resumeText);
    const normalizedStudentSkills = (Array.isArray(studentSkills) ? studentSkills : [])
      .map((s) => String(s || '').trim().toLowerCase())
      .filter(Boolean);

    const items = [];
    let matchedCount = 0;

    for (const skill of distinctSkills) {
      const aliases = getAliasesForSkill(skill);
      let matchedItem = null;
      let negatedItem = null;

      for (const { page, sentence } of sentences) {
        for (const alias of aliases) {
          const regex = buildWholeTermRegex(alias);
          if (regex.test(sentence)) {
            if (hasNegationBeforeTerm(sentence, alias)) {
              if (!negatedItem) {
                negatedItem = {
                  skill,
                  status: 'negated',
                  sourcePage: page,
                  sentence,
                  aliasUsed: alias
                };
              }
            } else {
              matchedItem = {
                skill,
                status: 'matched',
                sourcePage: page,
                sentence,
                aliasUsed: alias
              };
              break;
            }
          }
        }
        if (matchedItem) break;
      }

      if (matchedItem) {
        matchedCount++;
        items.push(matchedItem);
      } else if (negatedItem) {
        items.push(negatedItem);
      } else {
        // Check if student explicitly listed the skill in profile even if not in sample text
        const inProfile = aliases.some((a) => normalizedStudentSkills.includes(a));
        items.push({
          skill,
          status: inProfile ? 'confirmed' : 'missing',
          sourcePage: null,
          sentence: inProfile ? 'Listed on student profile (self-reported)' : null,
          aliasUsed: null
        });
        if (inProfile) {
          matchedCount++;
        }
      }
    }

    const totalRequired = distinctSkills.length;
    const score = Math.round((matchedCount / totalRequired) * 100);

    return {
      items,
      matchedCount,
      totalRequired,
      label: `${matchedCount} of ${totalRequired}`,
      score
    };
  }
}

module.exports = SkillEvidenceService;
