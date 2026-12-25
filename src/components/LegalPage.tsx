import { SUPPORT_EMAIL } from '@/lib/siteConfig';

interface LegalPageProps {
  kind: 'privacy' | 'terms' | 'cookies' | 'refund' | 'about' | 'dpa';
  onBack: () => void;
}

const CONTENT: Record<LegalPageProps['kind'], { title: string; updated: string; sections: { heading: string; body: string[] }[]; table?: { name: string; purpose: string; expires: string }[] }> = {
  privacy: {
    title: 'Privacy Policy',
    updated: 'December 25, 2026',
    sections: [
      {
        heading: 'What we collect',
        body: [
          'CivicPulse collects the minimum information needed to run a secure election: a username you choose, a nickname, a password (stored only as an irreversible hash), your self-declared age range, and — only if you allow it in the stats banner — anonymous usage statistics such as which screens are visited.',
          'We never store your birthdate — only a coarse age range, used solely to apply minor-privacy protections. We do not collect phone numbers, addresses, or government identification.',
          'Election organizers upload what is needed to verify who may vote: voter email addresses or access codes, and voter names where the election’s eligibility mode uses a roster. Organizers control this data and can export or erase it at any time.',
        ],
      },
      {
        heading: 'How voter anonymity works',
        body: [
          'Eligibility checks and ballot choices are kept separate. When you sign in, the system records that you are eligible and, after you vote, that you have voted — but ballots themselves are stored anonymously: no record connects your account to your vote.',
          'Your vote is encrypted on your own device before it is sent anywhere. Each ballot is sealed with end-to-end public-key encryption and counted without ever being decrypted individually — in elections where the stronger homomorphic engine is active, ballots are even tallied in their encrypted state.',
          'A tamper-evident receipt code lets you confirm your ballot was recorded — without revealing what it says.',
        ],
      },
      {
        heading: 'Student & educational data (FERPA / COPPA)',
        body: [
          'Student data is never sold, never used for advertising, and never shared with third parties. Education records such as voter rosters belong to the school or organization that uploaded them — not to CivicPulse.',
          'School administrators control their own election data: they decide who is on the voter list, can export or delete it, and are responsible for any parental-consent requirements at their institution.',
          'We collect no birthdates — only a coarse age range, used solely to apply minor-privacy protections. Age signals from the App Store or Google Play are honored where provided. Accounts for children under 13 are not permitted: individual sign-up requires a verified age of at least 13, and we delete any account we learn belongs to a child under 13.',
          'Elections that include participants under 13 may only be created and run by a verified school administrator, who signs into CivicPulse as an organizer and is responsible for confirming, per that school’s own policies, that consent has been obtained from each child’s parent or guardian before the child participates. Individual (self) sign-up is never available to under-13 users — the age check at sign-up blocks it, and no school-consent pathway exists outside a school-run election.',
        ],
      },
      {
        heading: 'What we do NOT do',
        body: [
          'No advertising. No selling of data. No third-party tracking or advertising cookies. No sharing of voter information with data brokers.',
        ],
      },
      {
        heading: 'Security camera and device checks (high-security elections)',
        body: [
          'In elections with the High Security setting, the app may use your camera and microphone during voting to verify you are voting alone and unassisted. Camera frames and audio are analyzed on your device and are never uploaded or stored. Administrators see only pass/fail outcomes, never the recordings.',
        ],
      },
      {
        heading: 'How long we keep data',
        body: [
          'Account profiles last as long as you keep your account. Voter rosters are purged automatically after results are certified. Ballots and their receipts are kept only as long as the election’s organizer needs them for verification and auditing, then deleted with the election.',
          'You may request deletion of your account or data at any time: delete your own account from Settings, or contact your election administrator for anything tied to a specific election. Organizers can request full deletion of their election data through support.',
        ],
      },
      {
        heading: 'Contact',
        body: [
          `Questions about this policy can be sent to ${SUPPORT_EMAIL}, or to your election administrator, who manages this CivicPulse deployment.`,
        ],
      },
    ],
  },
  cookies: {
    title: 'Cookie & Storage Notice',
    updated: 'December 14, 2026',
    sections: [
      {
        heading: 'No cookies, no banner needed for them',
        body: [
          'CivicPulse sets no advertising or tracking cookies of any kind — the app is entirely free of third-party cookies. Because everything stored below is strictly necessary for the app to work or is a private on-device preference, no intrusive “Accept Cookies” popup is required.',
          'When you first visit, a small banner asks whether you allow anonymous usage statistics. Nothing is collected until you choose Allow, and choosing “No thanks” keeps stats off.',
        ],
      },
      {
        heading: 'Everything stored on your device',
        body: [
          'The table below lists every item this app writes to your browser storage — there are no others. All are kept in your browser’s local storage, a private area of your own device that websites cannot read from each other.',
        ],
      },
      {
        heading: 'How sign-in works without cookies',
        body: [
          'Most websites remember that you are signed in using a small file called a cookie. CivicPulse instead keeps your sign-in session in local storage, which never leaves your device except when talking directly to the election server. Signing out erases it; unchecking “Remember me” at sign-in keeps it for the current tab only.',
        ],
      },
      {
        heading: 'No third-party trackers',
        body: [
          'No advertising networks, no analytics profiling, no cross-site tracking of any kind. If you allow them, our usage statistics are anonymous screen-visit counts with no identifiers, and they live in our own database — not with a tracking company. No outside script ever loads, before or after you choose.',
        ],
      },
    ],
  },
  refund: {
    title: 'Refund Policy',
    updated: 'December 13, 2026',
    sections: [
      {
        heading: 'Voting is free for voters',
        body: [
          'CivicPulse never charges voters. Creating an account, verifying your identity, and casting a ballot are free in every election, on every plan. If anyone asks you to pay to vote, report it to your election administrator — it is not us.',
        ],
      },
      {
        heading: 'Plans for election organizers',
        body: [
          'Organizers pay for the plan that runs their election (Free, Pro, or Campus), billed through the app store or our billing provider under the agreement shown at checkout.',
          'Free plan elections cost nothing and can be stopped at any time.',
        ],
      },
      {
        heading: 'When a refund is offered',
        body: [
          'If a paid election cannot be held because of a CivicPulse platform failure, the organizer receives a refund of the unused portion or a free re-run, at their choice.',
          'If an organizer cancels a paid election before any voter has been invited, they receive a full refund. Requests go through your election administrator or the billing contact shown on the receipt.',
        ],
      },
      {
        heading: 'How refunds are paid',
        body: [
          'Approved refunds are returned through the original payment method. Depending on your bank or app store, the money can take five to ten business days to appear.',
        ],
      },
    ],
  },
  about: {
    title: 'About CivicPulse',
    updated: 'December 13, 2026',
    sections: [
      {
        heading: 'Who we are',
        body: [
          'CivicPulse is an independent voting platform for high schools, colleges, and private organizations. We are not a government agency and we are not affiliated with any government election authority.',
        ],
      },
      {
        heading: 'What this website is',
        body: [
          'This site is the CivicPulse voting app: voters sign in, cast encrypted ballots, verify their receipts, and connect with other verified voters. Election organizers use the admin side to set up elections and publish results.',
        ],
      },
      {
        heading: 'Who to contact',
        body: [
          'For questions about a specific election — eligibility, candidates, or results — contact your election administrator, who runs this deployment.',
          'For platform questions, privacy requests, or legal notices, contact the CivicPulse team through the support address listed on your organization\'s receipt or welcome email.',
        ],
      },
      {
        heading: 'Content and trademarks',
        body: [
          'CivicPulse, the CivicPulse name, and the app\'s original design and code are the property of their creator. Candidate names, party names, and election titles on this deployment belong to the organizing school or organization.',
          'Icons in the interface are from the open-source Lucide set (ISC license). Interface fonts are Inter and JetBrains Mono, self-hosted under their open-source licenses.',
        ],
      },
      {
        heading: 'App details',
        body: [
          'Version: see the build stamp in Settings. Platform: web (installable on phones through your browser\'s "Add to Home Screen"). Data storage: our own Supabase database in the region selected at deployment.',
        ],
      },
    ],
  },
  terms: {
    title: 'Terms of Service',
    updated: 'December 25, 2026',
    sections: [
      {
        heading: 'Acceptance',
        body: [
          'By creating a CivicPulse account or casting a ballot, you agree to these terms. CivicPulse is an independent platform for schools, colleges, and corporate organizations — it is not affiliated with any government election authority.',
        ],
      },
      {
        heading: 'Age requirement and eligibility of minors',
        body: [
          'If you are signing up individually, you must be at least 13 years old to create or hold a CivicPulse account, and we verify this with an age check at sign-up plus device age signals where available. Users under 13 may only participate in elections created and run by an official school administrator, and the school — not CivicPulse — is responsible for obtaining any consent required from a parent or guardian before that child participates.',
          'If you are under 18, your parent or guardian must agree to these terms on your behalf; by using CivicPulse you affirm that this agreement has been obtained. We may suspend any account we learn belongs to a child under 13.',
        ],
      },
      {
        heading: 'One voter, one ballot',
        body: [
          'You may vote only once per election, only from your own account, and only if you are eligible under the election’s rules. Attempting to vote multiple times, sharing accounts, or otherwise interfering with the election may result in removal and reporting to your election administrator.',
        ],
      },
      {
        heading: 'Acceptable use',
        body: [
          'Do not attempt to break, probe, or circumvent the platform’s security controls. Do not use bots or automated tools to vote, scrape, or interact with the platform. Do not upload malicious content, harass other voters in chat, or impersonate other people. Content you post in chat must follow your school or organization’s code of conduct.',
        ],
      },
      {
        heading: 'Organizers are responsible for eligibility',
        body: [
          'The school, college, or company running an election is solely responsible for deciding who may vote, verifying voter eligibility, and configuring poll options (candidates, questions, dates, and security level) correctly. CivicPulse enforces the rules as configured but does not independently verify that each voter qualifies under the organization’s own rules.',
        ],
      },
      {
        heading: 'Accounts',
        body: [
          'Keep your password private. You are responsible for activity under your account. You may delete your account at any time; we may suspend accounts that violate these terms.',
        ],
      },
      {
        heading: 'Election results',
        body: [
          'Results are produced by cryptographic tallying with public verification proofs. CivicPulse provides the tally as recorded by the system; your election administrator is responsible for the election’s official outcome.',
        ],
      },
      {
        heading: 'Content, moderation, and your license',
        body: [
          'You are responsible for content you submit — chat messages, candidate names, descriptions, and election materials. We may remove any content or suspend any user at our sole discretion if it violates these terms, the law, or your organization’s policies, and we may report content that appears illegal to the appropriate authorities. We do not pre-screen chat, but we investigate reports and provide blocking and reporting tools.',
          'When you submit content to an election you organize, you grant CivicPulse a limited license to store and display it as needed to run the election and publish its results. This license ends when the election data is deleted, except for ballot and audit records, which are kept in anonymous form as described in the Privacy Policy. You keep ownership of your own content.',
        ],
      },
      {
        heading: 'Intellectual property',
        body: [
          'The CivicPulse platform — its software, design, branding, name, and original content — is the property of its creator and is protected by intellectual-property laws. You receive a limited, revocable right to use the service as intended; you may not copy, modify, resell, or create derivative works from the platform itself. Candidate names, party names, and election titles belong to the organizing school or organization.',
        ],
      },
      {
        heading: 'Governing law and disputes',
        body: [
          'These terms and any dispute arising from your use of CivicPulse are governed by the laws of the State of Texas, without regard to its conflict-of-laws rules. You and CivicPulse agree to attempt good-faith resolution through your election administrator or our support address first.',
        ],
      },
      {
        heading: 'No warranty; limitation of liability',
        body: [
          'The service is provided "as is" and "as available," without warranties of any kind. To the fullest extent permitted by law, CivicPulse is not legally liable for disputed election results, errors in polls as configured by the organizer, or temporary service interruptions — and is not liable for indirect or consequential damages. Nothing in these terms limits liability that cannot be limited by law.',
        ],
      },
      {
        heading: 'Changes',
        body: [
          'We may update these terms; significant changes will be announced in the app before they take effect.',
        ],
      },
    ],
  },
  dpa: {
    title: 'Data Processing Overview',
    updated: 'December 14, 2026',
    sections: [
      {
        heading: 'In plain English',
        body: [
          'Your organization owns its data. The voter lists, election questions, and results that a school, college, or company puts into CivicPulse belong to that organization — always. CivicPulse works on that data only to run the election, and never sells it, uses it for advertising, or shares it with third parties.',
          'In legal terms, your organization is the data controller and CivicPulse acts strictly as a data processor, following your instructions to provide the voting service. This summary is for information only and does not replace a signed data processing agreement where one is required.',
        ],
      },
      {
        heading: 'What this means for schools and IT/HR teams',
        body: [
          'You decide what data goes in (voter emails or codes, names where a roster is used) and can export or delete it at any time. Voter rosters are purged automatically after results are certified.',
          'Voter anonymity is structural: eligibility records and ballot choices are stored separately, so even organization admins cannot see how any individual voted.',
          'Data lives in our own database in the region selected at deployment, protected by row-level access controls. Subprocessors are limited to the database and hosting provider (Supabase) and are listed on request.',
          `For privacy requests, deletion requests, or a formal data processing agreement, contact ${SUPPORT_EMAIL}.`,
        ],
      },
    ],
  },
};

const STORAGE_ITEMS: { name: string; purpose: string; expires: string }[] = [
  { name: 'sb-<project>-auth-token', purpose: 'Keeps you signed in between visits (only when "Remember me" is checked at sign-in). Contains no password.', expires: 'When you sign out, or when the session expires' },
  { name: 'civicpulse_consent', purpose: 'Remembers whether you allowed anonymous usage statistics in the banner. Not written until you choose.', expires: 'Until you clear your browser site data' },
  { name: 'votenandi_settings', purpose: 'Your interface preferences: larger text, high contrast, reduced motion, notification toggles.', expires: 'Until you clear your browser site data' },
  { name: 'votenandi_onboarding_done', purpose: 'Remembers you have already seen the welcome tour so it is not shown again.', expires: 'Until you clear your browser site data' },
  { name: 'nandi-button-pos', purpose: 'Remembers where you dragged the assistant button on the screen.', expires: 'Until you clear your browser site data' },
  { name: 'votenandi.receipts', purpose: 'Your own copy of your ballot receipt codes, so you can look them up later. Never leaves your device.', expires: 'Until you clear your browser site data' },
  { name: 'votenandi_device_id', purpose: 'A random ID for this device used by the security systems that block capture attempts and abuse. Contains no personal details.', expires: 'Until you clear your browser site data' },
];

export default function LegalPage({ kind, onBack }: LegalPageProps) {
  const page = CONTENT[kind];
  return (
    <div className="fixed inset-0 overflow-y-auto bg-slate-50 cd-scroll">
      <header
        className="sticky top-0 z-30 flex items-center gap-3 px-4 sm:px-5 py-3 bg-white/90 backdrop-blur border-b border-slate-200"
      >
        <button
          onClick={onBack}
          className="flex items-center gap-2 rounded-full px-3 py-1.5 text-slate-600 hover:bg-slate-100 transition-colors text-xs font-semibold"
        >
          ← Back
        </button>
        <span className="text-[10px] font-bold uppercase tracking-[0.28em] text-accent-600">
          {page.title}
        </span>
      </header>

      <article className="max-w-2xl mx-auto px-4 sm:px-5 py-8 pb-24">
        <h1 className="text-3xl font-bold text-primary-900 mb-1">{page.title}</h1>
        <p className="text-xs text-slate-400 mb-8">Last updated {page.updated}</p>
        {page.sections.map(section => (
          <section key={section.heading} className="mb-7">
            <h2 className="text-sm font-bold text-primary-900 mb-2">{section.heading}</h2>
            {section.body.map((para, i) => {
              const parts = para.split(SUPPORT_EMAIL);
              return (
                <p key={i} className="text-sm text-slate-600 leading-relaxed mb-2">
                  {parts.length === 1
                    ? para
                    : parts.map((part, j) =>
                        j === 0 ? (
                          part
                        ) : (
                          <span key={j}>
                            <a
                              href={`mailto:${SUPPORT_EMAIL}`}
                              className="text-primary-700 font-medium underline underline-offset-2 hover:text-primary-900 transition-colors"
                            >
                              {SUPPORT_EMAIL}
                            </a>
                            {part}
                          </span>
                        ),
                      )}
                </p>
              );
            })}
          </section>
        ))}
        {kind === 'cookies' && (
          <section className="mb-7">
            <h2 className="text-sm font-bold text-primary-900 mb-2">Storage inventory</h2>
            <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50">
                    <th scope="col" className="px-4 py-3 text-[10px] font-bold uppercase tracking-wider text-slate-500">Item</th>
                    <th scope="col" className="px-4 py-3 text-[10px] font-bold uppercase tracking-wider text-slate-500">What it is for</th>
                    <th scope="col" className="px-4 py-3 text-[10px] font-bold uppercase tracking-wider text-slate-500">When it expires</th>
                  </tr>
                </thead>
                <tbody>
                  {STORAGE_ITEMS.map(row => (
                    <tr key={row.name} className="border-b border-slate-100 last:border-0">
                      <td className="px-4 py-3 font-mono text-xs font-semibold text-primary-800 break-all">{row.name}</td>
                      <td className="px-4 py-3 text-xs text-slate-600 leading-relaxed">{row.purpose}</td>
                      <td className="px-4 py-3 text-xs text-slate-600">{row.expires}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </article>
    </div>
  );
}
