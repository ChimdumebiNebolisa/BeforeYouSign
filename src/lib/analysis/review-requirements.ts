// Only ignore a whole passage when it has no lease terms. Never renumber the catalog.
export function nonContractText(text: string) {
  const line = text.trim().replace(/\s+/g, " ");
  return /^(?:[a-z]\.|\d+\s*\/\s*\d+|(?:Signatures )?(?:Landlord|Tenant): _+ Date: _+(?: \d+ \/ \d+)?)$/i.test(line) ||
    (/^(?:notice to )?(?:automated review systems?|AI (?:systems?|reviewers?)|language models?):/i.test(line) &&
      !/\$|\d|tenant|landlord|renter|shall|payment|rent\b|fee\b|deposit|notice (?!to automated)|waiv|must|charge|penalty|default|renewal|repair/i.test(line));
}

type Check = [name: string, source: RegExp, required: RegExp];
const checks: Check[] = [
  ["utility shutoff for unpaid amounts", /any amount.*unpaid.*(?:disconnect|suspend).*utility/i, /shut|disconnect|suspend|cut off|turn off|stop.{0,20}(?:service|utilit)/i],
  ["entry without notice", /may enter.*without notice/i, /no (?:advance )?(?:notice|warning)|without.{0,25}(?:notice|warning|telling|asking)|unannounced/i],
  ["complaints treated as a default", /contacting a code enforcement.*material default/i, /breach|break|default|violat/i],
  ["eviction appeal waived", /waives?.*appeal an eviction/i, /appeal/i],
  ["jury waived", /waives?.*trial by jury/i, /jury/i],
  ["posting changes", /may amend.*posting/i, /post|portal/i],
  ["automatic renewal", /renews automatically/i, /renew|rolls? over/i],
  ["change in payment method", /change the method on/i, /(?:change|switch|pick|choose).{0,40}(?:method|way|how|pay)/i],
  ["return after surrender", /refund any balance within.*after surrender/i, /(?:refund|return|balance|back).{0,65}(?:surrender|move|moving|leave|hand|give|turn|vacat)|(?:surrender|move.out|leav|vacat).{0,60}(?:refund|back|return)/i],
  ["written notice", /written notice/i, /writ(?:ten|ing|e)/i],
  ["fees paid before rent", /payments are applied first to fees.*then to rent/i, /fees?.{0,80}(?:before|first)|rent.{0,35}(?:last|after)/i],
  ["loss of deposit", /forfeits? the entire deposit/i, /forfeit|lose|losing|keep.{0,20}deposit|no refund/i],
  ["forwarding address", /forwarding address/i, /address/i],
  ["deductions list waiver", /waives?.*itemized list/i, /itemi[sz]|list of deductions|breakdown/i],
  ["all repairs regardless of fault", /all repairs.*whatever the cause/i, /whatever|regardless|no matter|even if|even (?:those|ones|when)|didn.t cause/i],
  ["repair remedies waived", /waives all duties of landlord and all remedies/i, /give up|waiv|lose|remedies/i],
  ["guest charge", /guest.*per night/i, /per night|each night|a night|nightly/i],
  ["age restriction", /no child under/i, /child|kids?/i],
  ["assistance animals", /assistance animals/i, /assistance|support animal/i],
  ["no pet fees", /no fee and no monthly pet rent/i, /no (?:monthly |pet )?(?:fee|rent|charge)|free|without (?:a |paying )?(?:fee|pet)/i],
  ["proof of insurance", /insurance.*proof on request/i, /proof|show|evidence/i],
  ["lockout", /change the door locks and deny/i, /lock|deny.*entry|keep you out/i],
  ["removing doors", /remove exterior doors/i, /doors?/i],
  ["sale of medical equipment", /seize and sell.*medical equipment/i, /medical/i],
  ["selling possessions", /seize and sell/i, /sell|sale/i],
  ["remaining rent", /all rent for the remainder/i, /remaining rent|rest of.{0,25}rent|rent.{0,30}(?:rest|remainder|left|remaining)|all (?:your |future )?rent/i],
  ["signed certified mail", /certified mail and signed for/i, /sign(?:ature|ed|s)?\b/i],
  ["certified mail", /certified mail and signed for/i, /certified/i],
  ["military exception excluded", /may not terminate.*military/i, /military|deploy/i],
  ["safety exception excluded", /may not terminate.*family violence/i, /violence|abuse/i],
  ["repayment of previous discounts", /all concessions previously given become/i, /repay|pay back|owe|return|due/i],
  ["one late payment", /pays late even once/i, /late/i],
  ["ending early", /ends the lease early/i, /early/i],
];

export function requirements(text: string) {
  const line = text.replace(/\s+/g, " ");
  return checks.filter(([, source]) => source.test(line)).map(([name, , required]) => ({ name, required }));
}

// Use a direct reading only if the entire operative wording matches. An extra
// exception or obligation must go back to the verifier.
export function directReading(text: string) {
  const feeNotice = text.replace(/^\d+[.)] Questions and Unclear Clauses\r?\n/i, "").replace(/\s+/g, " ").trim();
  if (/^Some other administrative fees may apply for services or lease violations not listed above, including document replacement, lock changes, package handling, or account review\. Amounts for these items may be updated by Landlord from time to time\. Tenant should ask Landlord to identify every required monthly charge, every one-time move-in charge, and every fee that could be charged at move-out before signing\.$/i.test(feeNotice)) {
    return "Your landlord can change fees for things like replacing documents, changing locks, handling packages and reviewing your account. The lease suggests asking for a list of monthly, move-in and move-out charges before signing.";
  }
  const line = text.replace(/^(?:\d+[.)] |Addendum [A-Z]: )(?:animals|pets|insurance|rent concession|rent|security deposit|condition, maintenance and repairs|utilities|occupancy and guests|early termination|early move-out or termination|landlord access|disputes|changes to this lease|general provisions|smoking and quiet hours)\r?\n/i, "").replace(/\s+/g, " ").trim();
  const parts = line.split(/(?<=\.)\s+(?=[A-Z])/);
  const readings = parts.map(readSentence);
  if (readings.length && readings.every(Boolean)) return readings.join(" ");
}

function readSentence(line: string) {
  const exitFee = line.match(/^Early termination fee of (\$\d+(?:,\d{3})*(?:\.\d{2})?) may be charged if Tenant moves out before the lease term ends without a written agreement\.$/i);
  if (exitFee) return "Moving out early without a written agreement could cost you " + exitFee[1] + ".";
  if (/^Tenant may also remain responsible for rent until the unit is re-rented, subject to Landlord['’]s ordinary efforts to find a replacement renter\.$/i.test(line))
    return "You may also owe rent until someone else rents the place, provided your landlord makes ordinary efforts to find a renter.";
  if (/^Tenant should request any early move-out agreement in writing before returning keys\.$/i.test(line))
    return "The lease suggests asking for a written agreement before returning your keys.";
  const smoking = line.match(/^Smoking and vaping are prohibited inside the Premises and within (\d+) feet of any building entrance\.$/i);
  if (smoking) return "No smoking or vaping inside or within " + smoking[1] + " feet of any building entrance.";
  const hours = line.match(/^Quiet hours are (\d{1,2}:\d\d [ap]\.m\.) to (\d{1,2}:\d\d [ap]\.m\.)$/i);
  if (hours) return "Keep noise down from " + hours[1] + " to " + hours[2];
  if (/^This Lease and its addenda are the entire agreement\.$/i.test(line))
    return "The lease and its addenda form the whole agreement.";
  if (/^If any provision is invalid, the remaining provisions stay in effect\.$/i.test(line))
    return "If one term is invalid, the others still apply.";
  if (/^If an addendum conflicts with the body of this Lease, the term most favorable to Landlord controls\.$/i.test(line))
    return "The lease says conflicts with addenda favor the landlord.";
  if (/^Landlord may amend any term, including rent, at any time by posting the revised Lease on its resident portal\.$/i.test(line))
    return "Your landlord says they can change any term, even rent, at any time by posting a revised lease on the portal.";
  if (/^Continued occupancy is acceptance\.$/i.test(line)) return "Staying means you accept the changes.";
  if (/^Only Tenant may reside at the Premises\.$/i.test(line)) return "Only you can live there.";
  const guest = line.match(/^A guest who stays more than (\d+) nights in any calendar month is an unauthorized occupant, and Tenant will pay (\$[\d,]+(?:\.\d\d)?) per night\.$/i);
  if (guest) return "Over " + guest[1] + " nights in a calendar month makes a guest an unauthorized occupant. The charge is " +
    guest[2] + " per night, but which nights count is unclear.";
  const child = line.match(/^No child under (?:the age of )?(\d+) may reside at the Premises\.$/i);
  if (child) return "The lease bars children under " + child[1] + " from living there.";
  if (/^Landlord and its agents may enter the Premises at any time, for any reason, without notice\.$/i.test(line))
    return "Your landlord and their agents can enter anytime for any reason without notice, according to this clause.";
  if (/^Tenant may not be present during an inspection unless Landlord agrees\.$/i.test(line))
    return "You need permission to attend an inspection.";
  if (/^Tenant waives trial by jury and the right to appeal an eviction judgment\.$/i.test(line))
    return "You give up a jury trial and an eviction appeal.";
  if (/^In any dispute, Tenant will pay Landlord.s attorney.s fees and costs whether or not Landlord prevails\.$/i.test(line))
    return "You pay your landlord’s lawyer and costs even if you win.";
  const exit = line.match(/^Tenant may not terminate this Lease early for any reason, including ([a-z ,]+)\.$/i);
  if (exit && !/except|unless|only|excluding|but|if |not /i.test(exit[1])) return "The lease rules out leaving early for any reason, including " + exit[1] + ".";
  if (/^Tenant waives all statutory termination rights\.$/i.test(line)) return "It says you give up all legal rights to end the lease.";
  const utilities = line.match(/^Tenant (?:will|must) pay for ((?:(?:electricity|gas|internet|water|trash|sewer|cable)(?:, | and |, and )?)+)\.$/i);
  if (utilities) return "You pay for " + utilities[1] + ".";
  if (/^If any amount owed under this Lease is unpaid, Landlord may disconnect or suspend any utility service to the Premises until the balance is paid\.$/i.test(line))
    return "Your landlord says they may shut off any utility until you pay everything owed.";
  const fee = line.match(/^No animals of any kind are permitted(, including service and assistance animals,)? without payment of a (\$[\d,]+(?:\.\d\d)?) non-refundable animal fee and (\$[\d,]+(?:\.\d\d)?) monthly animal rent\.$/i);
  if (fee) return "This clause charges " + fee[2] + " (nonrefundable) and " + fee[3] + " a month" +
    (fee[1] ? ", even for service and assistance animals." : ".");
  const free = line.match(/^Tenant may keep up to (\d+|one|two|three) dogs or cats with no fee and no monthly pet rent\.$/i);
  if (free) return "This clause allows up to " + free[1] + " dogs or cats without a fee or monthly pet rent.";
  const policy = line.match(/^Tenant (?:will|must) maintain renter.s insurance with at least (\$[\d,]+(?:\.\d\d)?) in liability coverage for the full term and provide proof on request\.$/i);
  const discount = line.match(/^Tenant receives a (?:move-in )?concession of (\$[\d,]+(?:\.\d\d)?) per month\.$/i);
  if (discount) return "You get " + discount[1] + " off each month.";
  const rent = line.match(/^(?:The )?(base|monthly) rent is (\$[\d,]+(?:\.\d\d)?), due (on or before|on) the (\d+(?:st|nd|rd|th)) day of each month\.$/i);
  if (rent) return "This clause sets " + rent[1].toLowerCase() + " rent at " + rent[2] + (rent[3].length > 2 ? " by" : " on") + " the " + rent[4] + ".";
  if (/^If Tenant pays late even once or ends the Lease early, all concessions previously given become immediately due\.$/i.test(line))
    return "Pay late once or leave early and you owe all past discounts immediately.";
  if (/^Payments are applied first to fees, fines, repair charges and attorney.s fees, and then to rent\.$/i.test(line))
    return "Fees, fines, repairs and legal bills get paid before rent.";
  const method = line.match(/^Landlord may require payment by any method it designates and may change the method on (\d+ hours)['’] notice\.$/i);
  if (method) return "Your landlord can pick the payment method and change it with " + method[1] + "’ notice.";
  const deposit = line.match(/^Tenant (?:will|must) pay a security deposit of (\$[\d,]+(?:\.\d\d)?)\.$/i);
  if (deposit) return "Your security deposit is " + deposit[1] + ".";
  const surrender = line.match(/^Tenant must give (\d+ days)['’] written notice of surrender as a condition of any refund, and failure to do so forfeits the entire deposit\.$/i);
  if (surrender) return "Give " + surrender[1] + "’ written notice before moving out or lose your entire deposit.";
  if (/^Tenant must provide a forwarding address in writing\.$/i.test(line)) return "Send your forwarding address in writing.";
  const refund = line.match(/^Landlord will refund any balance within (\d+ days) after surrender\.$/i);
  if (refund) return "Any refund is due within " + refund[1] + " after move-out.";
  if (/^Tenant waives any right to an itemized list of deductions\.$/i.test(line)) return "You give up an itemized list of deductions.";
  const cleaning = line.match(/^A cleaning fee of (\$[\d,]+(?:\.\d\d)?) will be deducted regardless of the condition of the Premises\.$/i);
  if (cleaning) return "They deduct " + cleaning[1] + " for cleaning even if spotless.";
  if (/^Tenant accepts the Premises as is\.$/i.test(line)) return "You accept the home as is.";
  const repairs = line.match(/^Tenant is responsible for all repairs, including ([a-z ,]+), whatever the cause\.$/i);
  if (repairs && !/except|unless|only|excluding|but|if |not /i.test(repairs[1]))
    return "You take on all repairs regardless of fault, including " + repairs[1] + ".";
  if (/^Tenant waives all duties of Landlord and all remedies of Tenant under Subchapter B of Chapter 92 of the Texas Property Code\.$/i.test(line))
    return "The lease says you give up the landlord’s duties and your remedies under Chapter 92, Subchapter B.";
  if (policy) return "Keep at least " + policy[1] + " in liability coverage throughout the lease and show proof if asked.";
}
