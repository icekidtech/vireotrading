import type { Metadata } from "next";
import { LEGAL_VERSIONS } from "@/lib/legal";
import styles from "../legal.module.css";

export const metadata: Metadata = { title: "Terms of Service", description: "The terms for using Vireo Trading." };

export default function TermsPage() {
  return (
    <>
      <h1>Terms of Service</h1>
      <p className={styles.meta}>
        Version {LEGAL_VERSIONS.terms} · Effective December 2025
      </p>
      <h2>The short version</h2>
      <ul>
        <li>Vireo Trading is a charting tool. It is <strong>not</strong> a broker, and it does <strong>not</strong> give financial advice.</li>
        <li>Prices and marks on the chart can be late, incomplete or wrong. Check them before you rely on them.</li>
        <li>You can lose money trading. Your decisions are yours.</li>
        <li>It is an early-access product: features change, and things can break.</li>
      </ul>
      <p>This summary helps you read the terms. It does not replace them.</p>
      <h2>1. Accepting these terms</h2>
      <p>These terms are an agreement between you and Vireo Finance (&quot;we&quot;, &quot;us&quot;). They apply to the Vireo Trading website and app (the &quot;Service&quot;).</p>
      <p>You accept them when you create an account and confirm that you agree. If you do not agree, do not use the Service.</p>
      <p>You must be at least 18 years old, and legally allowed to use the Service where you live. If you use it for a business, you confirm that you may agree to these terms for that business.</p>
      <h2>2. What the Service does</h2>
      <p>The Service shows price charts and lets you draw on them. It currently offers:</p>
      <ul>
        <li>charts for gold (XAUUSD) and Bitcoin (BTCUSD) on several timeframes;</li>
        <li>drawing and measuring tools;</li>
        <li>AI and automated marking of chart patterns, where that feature is offered to you;</li>
        <li>saving your drawings and settings to your account.</li>
      </ul>
      <p>The Service does <strong>not</strong> place orders, hold money or assets, or connect to a broker or exchange account.</p>
      <p>The Service is in <strong>early access</strong>. We may add, change or remove features, markets and limits. If we remove something important or close the Service, we will try to tell you in advance.</p>
      <h2>3. No financial advice</h2>
      <p>Nothing in the Service is financial, investment, tax or legal advice. Charts, prices, drawings, long and short position tools, Fibonacci levels, fair value gaps, breaker blocks and any AI marks are tools for your own analysis. They are <strong>not</strong> recommendations or signals to buy, sell or hold anything.</p>
      <p>We do not know your finances or goals, and we are not your adviser. Past price movement does not tell you what will happen next. Trading can lose you money, including more than you first put in with some products offered by others. Get independent advice if you need it.</p>
      <h2>4. Market data</h2>
      <p>Price data comes from third-party providers. Their trading sessions and candle times may differ from other charts you use.</p>
      <ul>
        <li>Prices may be delayed, missing, interrupted or wrong. A &quot;Live&quot; label means prices are streaming, not that they are guaranteed to be accurate or current.</li>
        <li>Prices shown are for information only. They are not quotes at which anyone will trade with you.</li>
        <li>You may use the data only to view and analyse charts for yourself. Do not copy, collect, resell, republish or feed it into another product.</li>
      </ul>
      <p>Data providers may set further conditions, and we may have to limit or remove data to meet them.</p>
      <h2>5. AI and automated marking</h2>
      <p>Automated marks are produced by software from chart data. They can miss patterns, mark patterns that are not there, or be wrong. Different methods can give different results. Check every mark yourself before you rely on it. You can move or delete marks.</p>
      <h2>6. Your account</h2>
      <ul>
        <li>Give an email address you control and keep it up to date.</li>
        <li>Choose a strong password of at least 8 characters, and keep it secret.</li>
        <li>One person per account. Do not share or sell your account.</li>
        <li>You are responsible for what happens under your account.</li>
      </ul>
      <p>Tell us at <a href="mailto:info@vireofinance.app">info@vireofinance.app</a> if you think someone else has got into your account. You can sign out of all your devices from your account settings.</p>
      <h2>7. Acceptable use</h2>
      <p>You must not:</p>
      <ul>
        <li>break the law, or anyone&apos;s rights, while using the Service;</li>
        <li>try to get into accounts, data or systems that are not yours, or test our security without written permission;</li>
        <li>send harmful code, or disrupt or overload the Service;</li>
        <li>use bots, scrapers or scripts to access the Service or collect its data;</li>
        <li>get around limits, including limits on how many drawings you can keep or how often you can change them;</li>
        <li>copy or reverse engineer the Service, except where the law says you may;</li>
        <li>use the Service or its data to build a competing product.</li>
      </ul>
      <p>If you break these rules, we may limit, suspend or close your account.</p>
      <h2>8. Ownership</h2>
      <p><strong>Ours.</strong> The Service, including its software, design, name and logo, belongs to us or our licensors. We give you a personal, non-exclusive, non-transferable right to use it under these terms. This right ends when your account does.</p>
      <p><strong>Yours.</strong> Your drawings and settings (&quot;your content&quot;) remain yours. You allow us to store, copy and process them only as needed to run, secure and fix the Service. We do not sell them.</p>
      <p><strong>Feedback.</strong> If you send us ideas or suggestions, we may use them without owing you anything.</p>
      <p>The Service includes open-source software, which has its own licences. Charts are built with TradingView Lightweight Charts(TM). We are not affiliated with, or endorsed by, TradingView.</p>
      <h2>9. Price and payment</h2>
      <p>We do not currently charge for the Service. If we introduce paid plans, we will tell you the price, billing period, renewal and refund terms before you buy. You will not be charged unless you choose a paid plan.</p>
      <h2>10. Privacy</h2>
      <p>Our Privacy Policy explains what personal information we collect, why, and your rights over it. It is a separate document: <a href="/privacy">Privacy Policy</a>.</p>
      <p>We may send emails needed to run your account, such as confirming your address, resetting your password and security notices.</p>
      <h2>11. No warranties</h2>
      <p>The Service is provided <strong>&quot;as is&quot; and &quot;as available&quot;</strong>. As far as the law allows, we make no promises, express or implied, that it will be uninterrupted, error-free or secure, that data or marks will be accurate, that your content will never be lost, or that using it will lead to any trading result. Keep your own record of anything important.</p>
      <h2>12. Limits on our liability</h2>
      <p>As far as the law allows:</p>
      <ul>
        <li>we are not liable for <strong>trading or investment losses</strong>, lost profits, lost opportunities or lost data;</li>
        <li>we are not liable for indirect, incidental, special or consequential loss;</li>
        <li>our total liability for all claims about the Service is limited to the greater of the amount you paid us in the 12 months before the claim, or US$100.</li>
      </ul>
      <p>Nothing in these terms limits liability that cannot legally be limited, such as for fraud, or for death or personal injury caused by negligence. If you are a consumer, you keep all the rights the law gives you.</p>
      <h2>13. Indemnity</h2>
      <p>If someone makes a claim against us because you broke these terms or the law, or misused the Service, you will cover our reasonable losses and costs from that claim, as far as the law allows.</p>
      <h2>14. Ending your account</h2>
      <p>You may stop using the Service at any time. To have your account and its contents deleted, email <a href="mailto:info@vireofinance.app">info@vireofinance.app</a> from the address on the account. We may keep some records where the law requires it or to protect against fraud and abuse.</p>
      <p>We may suspend or close your account if you break these terms, if the law requires it, or if we stop offering the Service. Where it is reasonable, we will tell you first and give you the chance to ask for a copy of your drawings.</p>
      <p>Sections that by their nature should continue after your account ends (including 3, 8, 11, 12, 13 and 15) do so.</p>
      <h2>15. Disputes and governing law</h2>
      <p>Please contact us first at <a href="mailto:info@vireofinance.app">info@vireofinance.app</a>. We will try to resolve the matter within 30 days.</p>
      <p>If we cannot, these terms are governed by the law of the Federal Republic of Nigeria, and its courts decide the dispute. If you are a consumer, you also keep the protection of the mandatory law where you live, and any right to bring a claim there.</p>
      <h2>16. Changes to these terms</h2>
      <p>We may update these terms. We will change the version and date above. For important changes, we will tell you by email or in the app at least 14 days before they apply, unless the law requires a faster change. If you do not agree, stop using the Service and ask us to delete your account. Using it after the change takes effect means you accept it.</p>
      <h2>17. General</h2>
      <p>If part of these terms cannot be enforced, the rest still applies. If we do not enforce a right straight away, we do not give it up. You may not transfer this agreement without our consent. We may transfer it as part of a merger or sale of the business, without reducing your rights. These terms and the documents they link to are the whole agreement about the Service.</p>
      <h2>18. Contact</h2>
      <p>Vireo Finance <a href="mailto:info@vireofinance.app">info@vireofinance.app</a></p>
    </>
  );
}
