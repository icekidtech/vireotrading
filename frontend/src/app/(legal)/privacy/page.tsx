import type { Metadata } from "next";
import { LEGAL_VERSIONS } from "@/lib/legal";
import styles from "../legal.module.css";

export const metadata: Metadata = { title: "Privacy Policy", description: "What Vireo Trading collects and why." };

export default function PrivacyPage() {
  return (
    <>
      <h1>Privacy Policy</h1>
      <p className={styles.meta}>
        Version {LEGAL_VERSIONS.privacy} · Effective December 2025
      </p>
      <h2>The short version</h2>
      <ul>
        <li>We collect what we need to run your account and save your work: mainly your email, a scrambled form of your password, your drawings and settings, and technical logs.</li>
        <li>We do <strong>not</strong> sell your personal information, and we do <strong>not</strong> use advertising or tracking cookies.</li>
        <li>You can ask to see, correct or delete your information.</li>
      </ul>
      <h2>Who we are</h2>
      <p>Vireo Finance (&quot;we&quot;, &quot;us&quot;) runs Vireo Trading and decides how your personal information is used. This policy follows the Nigeria Data Protection Act 2023. Contact us at <a href="mailto:info@vireofinance.app">info@vireofinance.app</a>.</p>
      <h2>What we collect</h2>
      <ul>
        <li><strong>Account:</strong> your email address, and your password stored only as a one-way hash. We cannot read your password.</li>
        <li><strong>Your work and settings:</strong> drawings, drawing styles and saved colours, theme, and whether you have confirmed your email or closed reminders.</li>
        <li><strong>Agreement records:</strong> which version of our Terms of Service and Privacy Policy you accepted, and when.</li>
        <li><strong>Sign-in and email records:</strong> hashed sign-in tokens and single-use email links, their dates, and how often you have asked us to email you.</li>
        <li><strong>Technical logs:</strong> IP address, the request made (without passwords or page contents), time, result, browser type and account identifier. Security events, such as failed sign-ins, are logged with a fingerprint of the email address instead of the address itself.</li>
        <li><strong>Messages and feedback:</strong> what you send us if you contact us, write in the support chat or give feedback in the app, including your ratings of tools. Our team reads these together with your email address. If you use the contact form, we keep the name, email address and message you give, to answer you; you do not need an account. If you fill in the trader survey, we keep your answers, which are anonymous unless you choose to leave an email address or phone number.</li>
      </ul>
      <p>Team members with administrator access can see your account details (email, name, dates), how much you have used the Service and what you have sent us, so they can support you and keep it safe. They cannot see your password.</p>
      <p>We do not ask for payment details, identity documents or brokerage account details.</p>
      <h2>Why we use it, and our legal basis</h2>
      <ul>
        <li><strong>To provide the Service you asked for</strong> (performance of our contract with you): creating your account, signing you in, saving your drawings and sending account emails.</li>
        <li><strong>To keep the Service safe and working</strong> (our legitimate interests): preventing abuse, limiting how often things can be done, finding faults and investigating security incidents.</li>
        <li><strong>To meet legal obligations</strong>, including answering lawful requests from authorities.</li>
        <li><strong>With your consent</strong>, for anything else. We will ask first, and you can withdraw consent at any time.</li>
      </ul>
      <p>We do not use your information to make decisions about you that have legal or similarly significant effects. If an AI feature would send your personal information or content to another company, we will name that company here first.</p>
      <h2>Cookies and browser storage</h2>
      <p>We use only what the Service needs:</p>
      <ul>
        <li><strong>Sign-in cookies</strong>, which keep you signed in. They cannot be read by scripts on the page and expire within 14 days unless renewed by use.</li>
        <li><strong>A theme cookie and a menu cookie</strong>, which remember how you like the app to look.</li>
        <li><strong>Browser storage</strong>, which remembers the theme you picked on our website, and in the app that you have answered the AI helper, which tools you have used and been asked about, and whether you told us to stop asking, and a half-finished trader survey until you send it.</li>
      </ul>
      <h2>Who we share it with</h2>
      <p>We share information only with companies that help us run the Service, and only what each needs:</p>
      <ul>
        <li><strong>Groq, OpenAI and Anthropic</strong>, which power the AI assistant when you ask it something: whichever of them answers receives what you type and the chart&apos;s market and candles, not your name or email address.</li>
        <li><strong>Resend</strong>, which delivers our emails and receives your email address and the message.</li>
        <li><strong>Hosting, database and cache providers</strong>, which store and process the information above.</li>
        <li><strong>Application monitoring</strong> (NestJS Observe), where switched on, which receives technical logs and error details.</li>
      </ul>
      <p>If you choose to message us on WhatsApp, that conversation is carried by WhatsApp under its own terms, and we see your phone number.</p>
      <p>We may also disclose information where the law requires it, to protect people or the Service, or as part of a merger or sale of the business, in which case this policy continues to apply.</p>
      <p>Our market data providers supply prices to our servers. We do not send them your personal information.</p>
      <h2>Transfers outside Nigeria</h2>
      <p>Some of these companies process information outside Nigeria. Where they do, we rely on a safeguard permitted by the Nigeria Data Protection Act, such as adequate protection in that country or contractual commitments.</p>
      <h2>How long we keep it</h2>
      <p>We keep your account, drawings and agreement records while your account exists. Sign-in tokens and email links expire on their own. Logs are kept only as long as needed for security and fault-finding. When you ask us to delete your account, we delete your information within 30 days, except what we must keep by law or need to handle fraud, abuse or a dispute.</p>
      <h2>Security</h2>
      <p>We use measures suited to the risk, including hashed passwords and tokens, protected sign-in cookies, limits on repeated attempts and access controls. No system is completely secure. If a breach is likely to put your rights at risk, we will notify the Nigeria Data Protection Commission and you, as the law requires.</p>
      <h2>Your rights</h2>
      <p>You can ask us to:</p>
      <ul>
        <li>tell you what we hold about you and give you a copy;</li>
        <li>correct it or delete it;</li>
        <li>restrict or object to how we use it;</li>
        <li>give it to you in a portable format;</li>
        <li>stop using it where you had given consent.</li>
      </ul>
      <p>Email <a href="mailto:info@vireofinance.app">info@vireofinance.app</a> from the address on your account. We will answer within 30 days and may need to confirm it is you. You may also complain to the <a href="https://ndpc.gov.ng" rel="noreferrer">Nigeria Data Protection Commission</a>, though we would welcome the chance to help first.</p>
      <h2>Children</h2>
      <p>The Service is for people aged 18 or over. We do not knowingly collect information from anyone younger. Tell us if you think a child has created an account and we will delete it.</p>
      <h2>Changes to this policy</h2>
      <p>We may update this policy, and will change the version and date above. For important changes, we will tell you by email or in the app before they apply.</p>
    </>
  );
}
