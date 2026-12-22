import type { ExtractedTextPage } from "@/lib/pdf/extract-text";

export type RentSnippet = {
  page: number;
  quote: string;
};

export type RuleBasedFindingCategory =
  | "rent"
  | "deposit"
  | "fees"
  | "notice"
  | "renewal"
  | "maintenance"
  | "utilities";

export type RuleBasedFinding = {
  category: RuleBasedFindingCategory;
  page: number;
  quote: string;
};

export const SPELLED_NUMBER_PATTERN =
  "(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty(?:[- ](?:one|two|three|four|five|six|seven|eight|nine))?|thirty(?:[- ](?:one|two|three|four|five|six|seven|eight|nine))?|forty(?:[- ](?:one|two|three|four|five|six|seven|eight|nine))?|fifty(?:[- ](?:one|two|three|four|five|six|seven|eight|nine))?|sixty(?:[- ](?:one|two|three|four|five|six|seven|eight|nine))?|seventy(?:[- ](?:one|two|three|four|five|six|seven|eight|nine))?|eighty(?:[- ](?:one|two|three|four|five|six|seven|eight|nine))?|ninety(?:[- ](?:one|two|three|four|five|six|seven|eight|nine))?)";

const NO_LATER_DEPOSIT_DEADLINE = `\\b(?:no|not)\\s+later\\s+than\\s+(?:${SPELLED_NUMBER_PATTERN}(?:\\s*\\(\\s*\\d{1,3}\\s*\\))?|\\d{1,3})\\s+days?\\b`;
const NOTICE_MONTH_COUNT = `(?:${SPELLED_NUMBER_PATTERN}(?:\\s*\\(\\s*\\d{1,2}\\s*\\))?|\\d{1,2})`;

export function buildRuleBasedFindings(groups: {
  rent: RentSnippet[];
  deposit: RentSnippet[];
  fees: RentSnippet[];
  notice: RentSnippet[];
  renewal: RentSnippet[];
  maintenance: RentSnippet[];
  utilities: RentSnippet[];
}): RuleBasedFinding[] {
  const out: RuleBasedFinding[] = [];

  const append = (category: RuleBasedFindingCategory, items: RentSnippet[]) => {
    for (const item of items) {
      out.push({ category, page: item.page, quote: item.quote });
    }
  };

  append("rent", groups.rent);
  append("deposit", groups.deposit);
  append("fees", groups.fees);
  append("notice", groups.notice);
  append("renewal", groups.renewal);
  append("maintenance", groups.maintenance);
  append("utilities", groups.utilities);

  return out;
}

function dedupeSnippets(items: RentSnippet[]): RentSnippet[] {
  const seen = new Set<string>();
  const out: RentSnippet[] = [];

  for (const item of items) {
    const key = `${item.page}::${item.quote}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }

  return out;
}

function dedupeContainedFeeSnippets(items: RentSnippet[]): RentSnippet[] {
  const out: RentSnippet[] = [];

  for (const item of dedupeSnippets(items)) {
    const amounts = [...item.quote.matchAll(/\$([\d,]+(?:\.\d{2})?)/g)]
      .map((match) => match[1].replace(/,/g, ""))
      .sort();
    if (amounts.length === 0) {
      out.push(item);
      continue;
    }

    const duplicateIndex = out.findIndex((existing) => {
      if (existing.page !== item.page) return false;
      const existingAmounts = [...existing.quote.matchAll(/\$([\d,]+(?:\.\d{2})?)/g)]
        .map((match) => match[1].replace(/,/g, ""))
        .sort();
      const sameAmounts =
        amounts.length === existingAmounts.length &&
        amounts.every((amount, index) => amount === existingAmounts[index]);
      const contained =
        existing.quote.toLowerCase().includes(item.quote.toLowerCase()) ||
        item.quote.toLowerCase().includes(existing.quote.toLowerCase());

      return sameAmounts && contained;
    });

    if (duplicateIndex < 0) {
      out.push(item);
    } else if (item.quote.length > out[duplicateIndex].quote.length) {
      out[duplicateIndex] = item;
    }
  }

  return out;
}

export function findDepositSnippets(pages: ExtractedTextPage[]): RentSnippet[] {
  const patterns: RegExp[] = [
    /\bsecurity deposit in the amount of [a-z\s-]{1,100}dollars \(\$[\d,]+(?:\.\d{2})?\)/gi,
    /\bsecurity\s+deposit\b[^.;$\n]{0,180}\$[\d,]+(?:\.\d{2})?\b/gi,
    /\bsecurity\s+deposit\b[^.\n]{0,180}\b(?:one[\s-]+and[\s-]+(?:(?:one|a)[\s-]+)?half|1(?:\.5|\s+and\s+1\/2))\s+months?['’]?\s+rent\b[^.\n]{0,120}/gi,
    /\bsecurity\s+deposit\b[^.\n]{0,180}\b\d{1,3}(?:\.\d+)?\s*(?:%|percent)\s+of\s+(?:(?:the|current)\s+)?monthly\s+(?:rent|rental\s+rate)\b[^.\n]{0,120}/gi,
    new RegExp(`\\bsecurity\\s+deposit\\b[^.\\n]{0,180}\\b(?:${SPELLED_NUMBER_PATTERN}(?:\\s*\\(\\s*\\d{1,2}\\s*\\))?|\\d{1,2})\\s+weeks?['’]?\\s+rent\\b[^.\\n]{0,120}`, "gi"),
    /\bsecurity\s+deposit\b[^.\n]{0,180}\b(?:one(?:\s*\(\s*1\s*\))?|1)\s+month'?s?\s+rent\b[^.\n]{0,120}/gi,
    /\b(?:return(?:ed)?|refund(?:ed)?)\b[^.\n]{0,100}\b(?:security\s+)?deposit\b[^.\n]{0,80}\bwithin\s+(?:[a-z]+\s*\(\s*)?\d{1,3}\s*\)?\s+days?\b/gi,
    /\b(?:security\s+)?deposit\b[^.\n]{0,100}\b(?:return(?:ed)?|refund(?:ed)?)\b[^.\n]{0,80}\bwithin\s+(?:[a-z]+\s*\(\s*)?\d{1,3}\s*\)?\s+days?\b/gi,
    new RegExp(`\\b(?:return(?:ed)?|refund(?:ed)?)\\b[^.\\n]{0,100}\\b(?:security\\s+)?deposit\\b[^.\\n]{0,100}${NO_LATER_DEPOSIT_DEADLINE}`, "gi"),
    new RegExp(`\\b(?:security\\s+)?deposit\\b[^.\\n]{0,100}\\b(?:return(?:ed)?|refund(?:ed)?)\\b[^.\\n]{0,100}${NO_LATER_DEPOSIT_DEADLINE}`, "gi"),
    /\bdeposit\b[^.;$\n]{0,120}\$[\d,]+(?:\.\d{2})?\b/gi,
    /\$[\d,]+(?:\.\d{2})?\b[^.\n]{0,120}\b(?:as\s+(?:a\s+)?)?(?:security\s+)?deposit\b/gi,
  ];

  const matches: RentSnippet[] = [];

  for (const page of pages) {
    const text = page.text;
    if (!text) continue;

    for (const pattern of patterns) {
      pattern.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = pattern.exec(text)) !== null) {
        const quote = match[0].trim();
        if (quote.length < 10) continue;
        // Waivers and non-security deposits can use formulas as well as currency.
        const prefix = text.slice(Math.max(0, match.index - 30), match.index);
        if (/\b(?:no|pet|key|utility|parking)[\s-]+(?:security\s+)?$/i.test(prefix)) continue;
        if (/\b(?:waived|not required)\b/i.test(quote) ||
          /^\s+(?:(?:is|will be|has been) )?(?:waived|not required)\b/i.test(text.slice(pattern.lastIndex, pattern.lastIndex + 35))) continue;
        if (quote.includes("$")) {
          if (/\b(?:rent|fees?|charges?|pet|utilities|parking|deductions?)\b|[;$].*\$/i.test(quote)) continue;
          if (quote.startsWith("$") && !/^\$[\d,.]+\s+(?:as\s+)?(?:a\s+)?(?:security\s+)?deposit\b/i.test(quote)) continue;
        }
        matches.push({ page: page.page, quote });
      }
    }
  }

  return dedupeSnippets(matches);
}

export function findFeeSnippets(pages: ExtractedTextPage[]): RentSnippet[] {
  const patterns: RegExp[] = [
    /\bearly\s+(?:termination|move-?out)\b[^.\n]{0,180}\$[\d,]+(?:\.\d{2})?\b/gi,
    /\bearly\s+(?:termination|move-?out)\b[^.\n]{0,120}\b(?:fee|penalty|liquidated\s+damages)\b[^.\n]{0,100}\b(?:(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)(?:\s*\(\s*\d{1,2}\s*\))?|\d{1,2})\s+months?'?\s+rent\b[^.\n]{0,80}/gi,
    /\bearly\s+(?:termination|move-?out)\b[^.\n]{0,180}\bliquidated\s+damages\b[^.\n]{0,120}/gi,
    /\bbreak(?:ing)?\s+(?:the\s+)?lease\b[^.\n]{0,180}\$[\d,]+(?:\.\d{2})?\b/gi,
    /\breturned\s+payment(?:\s*\(nsf\))?\s+fee\b[^.\n]{0,140}\$[\d,]+(?:\.\d{2})?\b/gi,
    /\b(?:returned\s+payment|nsf)\b[^.\n]{0,120}\$[\d,]+(?:\.\d{2})?\b/gi,
    /\b(?:returned|dishonored|bounced)\s+checks?\b[^.\n]{0,120}\$[\d,]+(?:\.\d{2})?\b/gi,
    /\$[\d,]+(?:\.\d{2})?\b[^.\n]{0,120}\b(?:returned|dishonored|bounced)\s+checks?\b/gi,
    /\binsufficient\s+funds\b[^.\n]{0,120}\$[\d,]+(?:\.\d{2})?\b/gi,
    /\$[\d,]+(?:\.\d{2})?\b[^.\n]{0,120}\binsufficient\s+funds\b/gi,
    /\butility\s+(?:billing\s+and\s+processing|billing|processing)\s+fee\b[^.\n]{0,140}\$[\d,]+(?:\.\d{2})?(?:\s*(?:per|\/)\s*(?:month|mo))?\b/gi,
    /\bmarketing\s+fee\b[^.\n]{0,120}\$[\d,]+(?:\.\d{2})?\b/gi,
    /\b(?:monthly\s+)?service\s+charge\b[^.\n]{0,120}\$[\d,]+(?:\.\d{2})?(?:\s*(?:per|\/)\s*(?:month|mo))?\b/gi,
    /\bamenity\s+fee\b[^.\n]{0,120}\$[\d,]+(?:\.\d{2})?\b[^.\n]{0,80}/gi,
    /\bpackage(?:\s+acceptance)?\s+fee\b[^.\n]{0,120}\$[\d,]+(?:\.\d{2})?(?:\s*(?:per|\/)\s*package)?\b/gi,
    /\breserved\s+parking(?:\s+stall)?\s+fee\b[^.\n]{0,140}\$[\d,]+(?:\.\d{2})?(?:\s*(?:per|\/)\s*(?:month|mo|vehicle))?\b/gi,
    /\bpet[-\s]+rent\b[^.\n]{0,140}\$[\d,]+(?:\.\d{2})?\b[^.\n]{0,120}/gi,
    /\bholdover\b[^.\n]{0,160}\brent\b[^.\n]{0,160}(?:\$[\d,]+(?:\.\d{2})?|\d+(?:\.\d+)?\s*%)[^.\n]{0,120}/gi,
    /\blate\s+charge\b[^.\n]{0,160}(?:\$[\d,]+(?:\.\d{2})?|\d+(?:\.\d+)?\s*%)[^.\n]{0,120}/gi,
    /\blate[-\s]+payment\s+(?:fee|charge|penalty|assessment)\b[^.\n]{0,160}(?:\$[\d,]+(?:\.\d{2})?|\d+(?:\.\d+)?\s*%)[^.\n]{0,120}/gi,
    new RegExp(`\\blate(?:[-\\s]+payment)?[-\\s]+(?:fees?|charges?|penalties|assessments?)\\b[^.\\n]{0,160}\\b${SPELLED_NUMBER_PATTERN}(?:\\s*\\(\\s*\\d{1,3}\\s*\\))?\\s+percent\\b[^.\\n]{0,120}`, "gi"),
    /(?:\$[\d,]+(?:\.\d{2})?|\d+(?:\.\d+)?\s*%)[^.\n]{0,120}\blate[-\s]+payment\s+(?:fee|charge|penalty|assessment)\b/gi,
    /\b(?:past[-\s]due|overdue|delinquent|unpaid)\s+rent\b[^.\n]{0,160}\binterest\b[^.\n]{0,120}\d+(?:\.\d+)?\s*%[^.\n]{0,120}/gi,
    /\b(?:past[-\s]due|overdue|delinquent|unpaid)\s+rent\b[^.\n]{0,120}\b(?:fee|charge|penalty)\b[^.\n]{0,100}(?:\$[\d,]+(?:\.\d{2})?|\d+(?:\.\d+)?\s*%)[^.\n]{0,100}/gi,
    /\bassessment\b[^.\n]{0,100}\$[\d,]+(?:\.\d{2})?\s+per\s+day\b[^.\n]{0,100}\b(?:rent|rental payment)\b[^.\n]{0,60}\b(?:unpaid|overdue|past[-\s]?due|delinquent|late)\b[^.\n]{0,80}/gi,
    /\b(?:credit[-\s]?card\s+)?convenience\s+fee\b[^.\n]{0,120}\d+(?:\.\d+)?\s*%[^.\n]{0,120}/gi,
    /\b\d+(?:\.\d+)?\s*%\s+(?:credit[-\s]?card\s+)?convenience\s+fee\b[^.\n]{0,120}/gi,
    /\$[\d,]+(?:\.\d{2})?\s+(?:credit[-\s]?card\s+)?convenience\s+fee\b[^.\n]{0,120}/gi,
    /\b(?:late|administrative|application|processing|pet|parking|cleaning|move-?out|monthly)\s+fees?\b[^.\n]{0,160}(?:\$[\d,]+(?:\.\d{2})?|\d+(?:\.\d+)?\s*%)[^.\n]{0,120}/gi,
    /\b(?:lease\s+)?renewal\s+charges?\b[^.\n]{0,120}\$[\d,]+(?:\.\d{2})?\b[^.\n]{0,100}/gi,
    /\$[\d,]+(?:\.\d{2})?\b[^.\n]{0,100}\b(?:lease\s+)?renewal\s+charges?\b/gi,
    /\b(?:non-?refundable|one-?time)\s+[^.\n]{0,80}\bfees?\b[^.\n]{0,120}\$[\d,]+(?:\.\d{2})?\b/gi,
    /\$[\d,]+(?:\.\d{2})?\b[^.\n]{0,120}\b(?:late|administrative|pet|parking|cleaning)\s+fees?\b/gi,
    /\bfees?\s+of\s+\$[\d,]+(?:\.\d{2})?\b(?:\s+per\s+day\b[^.\n]{0,100})?/gi,
  ];

  const matches: RentSnippet[] = [];

  for (const page of pages) {
    const text = page.text;
    if (!text) continue;

    for (const pattern of patterns) {
      pattern.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = pattern.exec(text)) !== null) {
        const quote = match[0].replace(/\s+/g, " ").trim();
        if (quote.length < 12) continue;
        matches.push({ page: page.page, quote });
      }
    }
  }

  return dedupeContainedFeeSnippets(matches);
}

export function findNoticeSnippets(pages: ExtractedTextPage[]): RentSnippet[] {
  const patterns: RegExp[] = [
    /\b(?:[a-z]+(?:-[a-z]+)?\s*\(\s*)?\d{1,3}\s*\)?(?:[-\s\u2010-\u2015])*(?:(?:calendar|business)\s+)?(?:days?|hours?)['’]?\s+(?:prior\s+)?(?:written\s+)?notice\b[^.\n]{0,120}/gi,
    /\b(?:[a-z]+(?:-[a-z]+)?\s*\(\s*)?\d{1,3}\s*\)?(?:[-\s\u2010-\u2015])*(?:(?:calendar|business)\s+)?(?:days?|hours?)['’]?\s+(?:advance|prior)\s+(?:written\s+)?notice\b[^.\n]{0,120}/gi,
    /\bwritten\s+notice\b[^.\n]{0,160}\b(?:at\s+least\s+)?(?:[a-z]+\s*\(\s*)?\d{1,3}\s*\)?(?:[-\s\u2010-\u2015])*(?:(?:calendar|business)\s+)?(?:days?|hours?)(?:\b|['’](?=\s|[.,;:]|$))/gi,
    /\b(?:notify|notifies|notified)\b[^.\n]{0,100}\b(?:in\s+writing|written)\b[^.\n]{0,100}\b(?:(?:at\s+least|no\s+fewer\s+than|no\s+less\s+than|not\s+less\s+than)\s+)?(?:[a-z]+\s*\(\s*)?\d{1,3}\s*\)?(?:[-\s\u2010-\u2015])*(?:(?:calendar|business)\s+)?days?\b[^.\n]{0,100}\b(?:before|prior\s+to)\b[^.\n]{0,80}/gi,
    /\b(?:written\s+)?notice\b[^.\n]{0,160}\b(?:no\s+later\s+than|on\s+or\s+before|by)\s+(?:(?:january|february|march|april|may|june|july|august|september|october|november|december)\s+\d{1,2}(?:st|nd|rd|th)?(?:,?\s+\d{4})?|(?:0?[1-9]|1[0-2])\/(?:0?[1-9]|[12]\d|3[01])\/\d{2,4}|(?:the\s+)?\d{1,2}(?:st|nd|rd|th)\s+day\s+of\s+(?:the\s+)?month)\b/gi,
    new RegExp(
      `\\b${NOTICE_MONTH_COUNT}[-\\s]+(?:full\\s+)?(?:calendar\\s+)?months?(?:['’]s?)?\\s+(?:(?:advance|prior)\\s+)?(?:written\\s+)?notice\\b[^.\\n]{0,120}`,
      "gi",
    ),
    new RegExp(
      `\\b(?:written\\s+)?notice\\b[^.\\n]{0,160}\\b(?:at\\s+least\\s+)?${NOTICE_MONTH_COUNT}\\s+(?:full\\s+)?(?:calendar\\s+)?months?\\b[^.\\n]{0,80}`,
      "gi",
    ),
    /\bnotice\s+period\b[^.\n]{0,160}/gi,
    /(?<!written\s)\bnotice(?:\s+to\s+vacate)?\s+at\s+least\s+\d{1,3}\s+(?:calendar\s+)?days?\s+before\b[^.\n]{0,100}/gi,
    /\b(?:terminate|termination)\b[^.\n]{0,120}\b\d{1,3}\s*days?'?\s+(?:written\s+)?notice\b/gi,
    new RegExp(
      `\\b${SPELLED_NUMBER_PATTERN}[-\\s]+days?(?:['’]s?)?\\s+(?:prior\\s+)?(?:written\\s+)?notice\\b[^.\\n]{0,120}`,
      "gi",
    ),
  ];

  const matches: RentSnippet[] = [];

  for (const page of pages) {
    const text = page.text;
    if (!text) continue;

    for (const pattern of patterns) {
      pattern.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = pattern.exec(text)) !== null) {
        if (pattern === patterns[3]) {
          const sentenceStart = Math.max(text.lastIndexOf(".", match.index), text.lastIndexOf("\n", match.index)) + 1;
          const sentenceEnd = text.indexOf(".", match.index);
          const sentence = text.slice(sentenceStart, sentenceEnd < 0 ? text.length : sentenceEnd);
          if (/\b(?:lease|agreement|term)\b[^.\n]{0,60}\b(?:renew\w*\s+automatically|automatically\s+renew\w*)\b[^.\n]{0,120}\bunless\b/i.test(sentence)) {
            continue;
          }
        }
        const quote = match[0].replace(/\s+/g, " ").trim();
        if (quote.length < 15 || /\bnotice otherwise required by\b/i.test(quote)) continue;
        matches.push({ page: page.page, quote });
      }
    }
  }

  return dedupeSnippets(matches);
}

export function findRenewalSnippets(pages: ExtractedTextPage[]): RentSnippet[] {
  const patterns: RegExp[] = [
    /\bautomatic\s+renewal\b[^.\n]{0,200}/gi,
    /\bmonth-?to-?month\b[^.\n]{0,200}/gi,
    /\b(?:(?:automatically|auto-?)\s*)?renew(?:s|al|ed)?\b[^.\n]{0,200}\b(?:terms?|lease|agreement)\b/gi,
    /\b(?:extends?|extension)\b[^.\n]{0,160}\b(?:automatically|unless)\b/gi,
  ];

  const matches: RentSnippet[] = [];

  for (const page of pages) {
    const text = page.text;
    if (!text) continue;

    for (const pattern of patterns) {
      pattern.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = pattern.exec(text)) !== null) {
        const quote = match[0].replace(/\s+/g, " ").trim();
        if (quote.length < 12 || /^renewal of (?:the )?(?:lease|agreement)$/i.test(quote)) continue;
        matches.push({ page: page.page, quote });
      }
    }
  }

  return dedupeSnippets(matches);
}

export function findMaintenanceSnippets(pages: ExtractedTextPage[]): RentSnippet[] {
  const patterns: RegExp[] = [
    /\btenant\b[^.\n]{0,120}\b(?:replace|change)\b[^.\n]{0,80}\b(?:air\s+filters?|(?:hvac|furnace)(?:\s+air)?\s+filters?)\b[^.\n]{0,120}/gi,
    /\btenant\b[^.\n]{0,120}\b(?:maintain|maintenance|repair|clean|cleanliness)\b[^.\n]{0,120}/gi,
    /\btenant\b[^.\n]{0,120}\bresponsible\s+for\b[^.\n]{0,120}\b(?:pest\s+control|extermination)\b[^.\n]{0,120}/gi,
    /\b(?:pest\s+control|extermination)\b[^.\n]{0,120}\b(?:is|are)\s+(?:the\s+)?(?:tenant|resident)['’]s\s+responsibilit(?:y|ies)\b[^.\n]{0,120}/gi,
    /\blandlord\b[^.\n]{0,120}\b(?:maintain|maintenance|repair|structural)\b[^.\n]{0,120}/gi,
    /\b(?:minor|major)\s+repairs?\b[^.\n]{0,160}/gi,
    /\bmaintenance\s+and\s+repairs?\b[^.\n]{0,160}/gi,
  ];

  const matches: RentSnippet[] = [];

  for (const page of pages) {
    const text = page.text;
    if (!text) continue;

    for (const pattern of patterns) {
      pattern.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = pattern.exec(text)) !== null) {
        const quote = match[0].replace(/\s+/g, " ").trim();
        if (quote.length < 18) continue;
        if (/\bmaintain (?:in (?:strict )?confidence|confidentiality)\b|\bmaintenance of (?:reasonable )?(?:overall )?quiet\b/i.test(quote)) continue;
        const protectedReturnCondition =
          /\breturn\b[^.]{0,120}\bclean(?:liness)?\b/i.test(quote) &&
          /\b(?:ordinary|normal)\s+wear\s+and\s+tear\s+(?:is\s+)?excepted\b/i.test(quote);
        if (protectedReturnCondition) continue;
        matches.push({ page: page.page, quote });
      }
    }
  }

  return dedupeSnippets(matches);
}

export function findUtilitiesSnippets(pages: ExtractedTextPage[]): RentSnippet[] {
  const patterns: RegExp[] = [
    /\butilities\b[^.\n]{0,200}/gi,
    /\b(?:tenant|landlord)\b[^.\n]{0,120}\b(?:responsible|pays?|payment|reimburs(?:e|es|ement))\b[^.\n]{0,120}\b(?:electric(?:ity)?|gas|water|sewer|trash|internet|cable|heat)\b/gi,
    /\b(?:electric(?:ity)?|gas|water|sewer|trash)\b[^.\n]{0,120}\b(?:tenant|landlord)\b/gi,
  ];

  const matches: RentSnippet[] = [];

  for (const page of pages) {
    const text = page.text;
    if (!text) continue;

    for (const pattern of patterns) {
      pattern.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = pattern.exec(text)) !== null) {
        const quote = match[0].replace(/\s+/g, " ").trim();
        if (quote.length < 15 || /^utilities,? and (?:appliances|amenities|other services)(?: [a-z])?$/i.test(quote)) continue;
        matches.push({ page: page.page, quote });
      }
    }
  }

  return dedupeSnippets(matches);
}

export function findRentSnippets(pages: ExtractedTextPage[]): RentSnippet[] {
  const patterns: RegExp[] = [
    /\bmonthly (?:base )?rent in the amount of [a-z\s-]{1,100}dollars \(\$[\d,]+(?:\.\d{2})?\)/gi,
    /\bmonthly\s+installments?\s+(?:of|at)\s+\$[\d,]+(?:\.\d{2})?\b/gi,
    /\bmonthly\s+rental\b[^.;\n]{0,80}\$[\d,]+(?:\.\d{2})?\b/gi,
    /(?<!pet[\s-])\brent\b[^.;\n$]{0,200}\$[\d,]+(?:\.\d{2})?\b/gi,
    /\$[\d,]+(?:\.\d{2})?\b[^.\n]{0,200}\b(per\s+month|monthly|\/mo|each\s+month)\b/gi,
  ];

  const matches: RentSnippet[] = [];

  for (const page of pages) {
    const text = page.text;
    if (!text) continue;

    for (const pattern of patterns) {
      pattern.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = pattern.exec(text)) !== null) {
        const quote = match[0].trim();
        if (quote.length < 8) continue;
        const amountMatch = /\$[\d,]+(?:\.\d{2})?\b/.exec(match[0]);
        const amountIndex = amountMatch ? match.index + amountMatch.index : -1;
        const beforeAmount = amountIndex >= 0 ? text.slice(Math.max(0, amountIndex - 50), amountIndex) : "";
        const afterAmount = amountMatch
          ? text.slice(amountIndex + amountMatch[0].length, amountIndex + amountMatch[0].length + 50)
          : "";
        const annualRate =
          /\b(?:annual(?:ly)?|yearly|per\s+annum)\b[^.!?\n]{0,40}$/i.test(beforeAmount) ||
          /^[^.!?\n]{0,40}\b(?:per\s+year|a\s+year|annually|yearly|per\s+annum)\b/i.test(afterAmount);
        if (annualRate) continue;
        if (/\b(?:weekly|daily|biweekly|fortnightly|holdover)\b[^.;\n]{0,40}$/i.test(beforeAmount) ||
          /^\s*(?:(?:per|a|each|every|\/)\s*(?:day|week|fortnight)|weekly|daily|biweekly)\b/i.test(afterAmount)) continue;
        // A missed rent payment may trigger a separate charge.
        if (/\b(?:fees?|charges?|penalt(?:y|ies)|deposits?|assessment|interest)\b/i.test(match[0].split("$")[0])) continue;
        if (/\brent\s+(?:credits?|increases?|adjustments?|remains|unpaid|arrears)\b[^.;\n]*$/i.test(beforeAmount) ||
          /\b(?:not (?:to )?exceed|up to|capped at|less than|more than)\s*$/i.test(beforeAmount)) continue;
        const previousPeriod = text.lastIndexOf(".", Math.max(0, match.index - 1));
        const previousLineBreak = text.lastIndexOf("\n", Math.max(0, match.index - 1));
        const clausePrefix = text.slice(Math.max(previousPeriod, previousLineBreak) + 1, match.index);
        if (/\bassessment\b/i.test(clausePrefix)) continue;
        if (quote.startsWith("$") && !/\brent\b/i.test(clausePrefix.slice(clausePrefix.lastIndexOf(";") + 1) + quote)) continue;
        if (!/\brent\b/i.test(quote) && /\b(?:fee|charge|deposit)\b/i.test(clausePrefix)) continue;
        if (/\bpet[-\s]+rent\b|\bper\s+(?:approved\s+)?pets?\b/i.test(quote)) continue;
        matches.push({ page: page.page, quote });
      }
    }
  }

  return dedupeSnippets(matches);
}

/**
 * Phrases that suggest open-ended money or policy terms: surfaced for review, not interpreted as firm numbers.
 */
export function findUnclearLeasePhrases(pages: ExtractedTextPage[]): RentSnippet[] {
  const patterns: RegExp[] = [
    /\bTBD\b[^.\n]{0,120}/gi,
    /\bto\s+be\s+determined\b[^.\n]{0,120}/gi,
    /\bfees?\s+may\s+apply\b[^.\n]{0,120}/gi,
    /\b(?:fees?|charges?)\b[^.\n]{0,120}\b(?:amounts?\s+)?(?:determined|set)\s+by\s+(?:the\s+)?(?:landlord|management|owner|lessor)\b[^.\n]{0,120}/gi,
    /\b(?:fees?|charges?|(?:fee|rate|charge)\s+schedules?)\b[^.\n]{0,160}\b(?:may|can)\s+be\s+(?:revised|updated|changed|modified)\b[^.\n]{0,100}/gi,
    /\b(?:monthly\s+)?(?:rent|rental rate)\b[^.\n]{0,160}\b(?:then[-\s]?current|prevailing|fair)\s+market\s+(?:rent|rate)\b[^.\n]{0,80}/gi,
    /\bat\s+(?:the\s+)?landlord'?s?\s+discretion\b[^.\n]{0,120}/gi,
    /\b(?:its|their)\s+sole\s+discretion\b[^.\n]{0,120}/gi,
    /\bsubject\s+to\s+change\b[^.\n]{0,120}/gi,
  ];

  const matches: RentSnippet[] = [];

  for (const page of pages) {
    const text = page.text;
    if (!text) continue;

    for (const pattern of patterns) {
      pattern.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = pattern.exec(text)) !== null) {
        const quote = match[0].replace(/\s+/g, " ").trim();
        if (quote.length < 8) continue;
        const mayApplyWithExplicitCap =
          /\bfees?\s+may\s+apply\b/i.test(quote) &&
          /\b(?:up to|not\s+(?:to\s+)?exceed|maximum(?:\s+of)?|capped\s+at)\b[^.\n]{0,40}(?:\$[\d,]+(?:\.\d{2})?|\d+(?:\.\d+)?\s*%)/i.test(
            quote,
          );
        if (mayApplyWithExplicitCap) continue;
        matches.push({ page: page.page, quote });
      }
    }
  }

  return dedupeSnippets(matches);
}
