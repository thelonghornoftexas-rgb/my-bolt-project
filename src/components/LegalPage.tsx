interface LegalPageProps {
  kind: 'privacy' | 'terms' | 'cookies' | 'refund' | 'about';
  onBack: () => void;
}

const CONTENT: Record<LegalPageProps['kind'], { title: string; updated: string; sections: { heading: string; body: string[] }[] }> = {
  privacy: {
    title: 'Privacy Policy',
    updated: 'December 12, 2026',
    sections: [
      {
        heading: 'What we collect',
        body: [
          'CivicPulse collects the minimum information needed to run a secure election: a username you choose, a nickname, a password (stored only as an irreversible hash), your self-declared age range, and anonymous usage statistics such as which screens are visited.',
          'We never store your birthdate — only a coarse age range, used solely to apply minor-privacy protections. We do not collect phone numbers, addresses, or government identification.',
        ],
      },
      {
        heading: 'Ballot secrecy',
        body: [
          'Your vote is encrypted on your own device before it is sent anywhere. Ballots are stored anonymously: no record connects your account to your vote. Each ballot is sealed with end-to-end public-key encryption and counted without ever being decrypted individually — in elections where the stronger homomorphic engine is active, ballots are even tallied in their encrypted state.',
          'A tamper-evident receipt code lets you confirm your ballot was recorded — without revealing what it says.',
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
        heading: 'Your choices',
        body: [
          'You may delete your account at any time from Settings. Deleting your account removes your profile, messages, and connections. Anonymous ballots already cast remain counted but stay permanently disconnected from any identity.',
        ],
      },
      {
        heading: 'Contact',
        body: [
          'Questions about this policy can be sent to your election administrator, who manages this CivicPulse deployment.',
        ],
      },
    ],
  },
  cookies: {
    title: 'Cookie Policy',
    updated: 'December 13, 2026',
    sections: [
      {
        heading: 'Short version: no cookies, and stats only with your okay',
        body: [
          'CivicPulse does not use cookies — not for sign-in, not for analytics, not for anything else. When you first visit, a small banner asks whether you allow anonymous usage statistics. Nothing is collected until you choose Allow, and choosing “No thanks” keeps stats off.',
        ],
      },
      {
        heading: 'How sign-in works without cookies',
        body: [
          'Most websites remember that you are signed in using a small file called a cookie. CivicPulse instead keeps your sign-in session in your browser\u2019s local storage, which is a private area of your own device that websites you visit cannot read from each other.',
          'This session data never leaves your device except when talking directly to the election server, and signing out erases it. You can also wipe it any time by clearing your browser\u2019s site data.',
        ],
      },
      {
        heading: 'What else is stored on your device',
        body: [
          'Your interface preferences (larger text, high contrast, reduced motion), whether you have seen the welcome tour, and your stats choice from the banner are also kept in local storage. These are convenience settings only — nothing personal, nothing that identifies you to anyone else.',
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
    updated: 'December 12, 2026',
    sections: [
      {
        heading: 'Acceptance',
        body: [
          'By creating a CivicPulse account or casting a ballot, you agree to these terms. CivicPulse is an independent platform for schools and private organizations — it is not affiliated with any government election authority.',
        ],
      },
      {
        heading: 'One voter, one ballot',
        body: [
          'You may vote only once per election, only from your own account, and only if you are eligible under the election\'s rules. Attempting to vote multiple times, share accounts, or interfere with the election may result in removal and reporting to your election administrator.',
        ],
      },
      {
        heading: 'Acceptable use',
        body: [
          'Do not attempt to break, probe, or circumvent the platform\'s security controls. Do not upload malicious content, harass other voters in chat, or impersonate other people. Content you post in chat must follow your school or organization\'s code of conduct.',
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
          'Results are produced by cryptographic tallying with public verification proofs. CivicPulse provides the tally as recorded by the system; your election administrator is responsible for the election\'s official outcome.',
        ],
      },
      {
        heading: 'No warranty; liability',
        body: [
          'The service is provided "as is." To the fullest extent permitted by law, CivicPulse is not liable for indirect or consequential damages. Nothing in these terms limits liability that cannot be limited by law.',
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
};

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
            {section.body.map((para, i) => (
              <p key={i} className="text-sm text-slate-600 leading-relaxed mb-2">{para}</p>
            ))}
          </section>
        ))}
      </article>
    </div>
  );
}
