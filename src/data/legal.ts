/**
 * Legal document content.
 *
 * Every sentence here describes something the product does, and the privacy table is checked against the schema by
 * `scripts/test-legal.mjs`. Nothing invents a company name, an address, a jurisdiction or a liability cap: those are
 * the operator's to state, and this file says nothing where it has no fact. The refund policy and the trading name
 * were stated by the owner on 21 Dec 2026.
 */
import { brand } from "../../brand.config";
type Kind = "privacy" | "terms" | "legal" | "refunds";
type Section = {
  heading: string;
  body: string[];
  checklist?: string[];
  /** A claim checked against the schema, with the table that makes it verifiable. */
  rows?: { what: string; why: string; where: string }[];
};

const docs: Record<Kind, { title: string; description: string; lead: string; sections: Section[] }> = {
  privacy: {
    title: "Privacy",
    description: "What this product collects, why, how long it keeps it, and how to have it deleted.",
    lead: "What is collected, what it is used for, how long it is kept, and who it is shared with.",
    sections: [
      {
        heading: "What is collected",
        body: [
          "Account details you provide or that a sign-in provider returns: an identifier, an email address, a display name. An account made by paying from a wallet has the wallet's address instead of an email address.",
          "Machine metadata: the size of each computer, when it was created, started, paused or deleted, and its billing state.",
          "Usage metadata needed to run the service: requests to the web app, terminal session starts, and the sign-in events that protect the account.",
          "Billing records for credit top-ups: the amount, the coin, the deposit address and whether it was paid. For a USDC payment signed with a wallet (x402): the wallet's address, the amount and the transaction. The signed payment is passed to a settlement service, PayAI or Radius, which sends it to the Base network. A crypto payment is public on its own network, which this service cannot change.",
          "The following table is checked against the database schema, not against this description. Each row names the table that holds it, so the claim can be verified by reading the code rather than by trusting this page.",
        ],
        /* Verified against the schema by scripts/test-legal.mjs. */
        rows: [
          { what: "Your email address", why: "To sign you in, and to tell you about your payments, your credit and your computers. It is the only identifier in the account, unless a wallet made the account: then it holds that wallet's address and no email is sent. Never used for marketing.", where: "users.email" },
          { what: "USDC payments signed with a wallet: the address, the amount, the signed payment and the transaction", why: "So each payment is credited once and can be traced.", where: "x402_payments" },
          { what: "The machines you create and their state", why: "So they can exist, be paused, and be resumed.", where: "computers" },
          { what: "Money movements", why: "Grants, top-ups, usage, refunds. Append-only, so a balance can always be explained.", where: "ledger" },
          { what: "Why a machine stopped", why: "A stop with no charge is otherwise unexplained.", where: "machine_events" },
          { what: "Which account emails were sent", why: "So each payment or deletion email goes out once. Ids only, no message text.", where: "account_mail" },
          { what: "Your Telegram chat id, if you connect Telegram, and whether you let that chat give your agents work", why: "So the bot can answer you and send the messages you chose. Removed when you disconnect or delete your account.", where: "telegram_links" },
          { what: "With Work from Telegram: which message an agent works on or shows a terminal, on which computer, and when", why: "To bring each answer to the right message, and your reply to the right terminal. What was written is not in it. Deleted after 60 days, or when you disconnect.", where: "telegram_work, telegram_messages" },
          { what: "How much processor, memory and disk each running computer uses, every five minutes", why: "To draw the graphs under Usage. Deleted after seven days.", where: "computer_samples" },
          { what: "The name of a program that mines cryptocurrency, if one runs on your computer", why: "Mining is not allowed. Running programs are checked every five minutes, by their name and start command. Only a match is kept, for a person to look at. Your files are not read.", where: "misuse_flags" },
          { what: "Why an account was blocked or unblocked, by whom and when", why: "So each decision can be explained and checked later. Kept as a record, also after the account is deleted.", where: "misuse_cases" },
          /* Only once card purchases are open. */
          ...(brand.token.cardBuy
            ? [{ what: "Card purchases of the token we refused: the wallet, the country and the time", why: "To keep to sanctions law and to the countries where card purchases are offered. Your IP address is not stored with it.", where: "card_refusals" }]
            : []),
          { what: "Races you chose to share by link: the task, the results and, if you chose it, the code", why: "To show the page to anyone who has the link, until you take it offline.", where: "race_shares" },
          { what: "Terminals you let people watch: the title, which computer, when it started and ends, and how often it was opened", why: "To show the page to anyone who has the link while it is live. What the terminal shows is passed on and never stored. Deleted 30 days after it ends.", where: "live_shares" },
          { what: "Pages you put online with Make: the page itself, its name and picture, the idea if you chose to show it, which AI made it, how long it took, and how often it was opened", why: "To show the page to anyone who has the link, also while your computer is paused, until you take it offline or delete your account.", where: "made_pages" },
          { what: "Your Cubit: its name, its greeting, which computer it is on, whether its page is open, and how many answers visitors got", why: "To find it and to show its page. What you teach it, what it learned and what anyone says to it is on your computer and not stored here. Deleted when you delete it, its computer or your account.", where: "cubits" },
          { what: "Cubs you raise: their name, looks and settings, what they love, their notebook, and what they were given to eat", why: "To let them live on your computer and to show their page. What you teach one is not shown there. Deleted when you let it go or delete your account.", where: "raised_cubs, raised_meals" },
          { what: "What your cubs make: each page with its picture, its title, what the cub says about it, which AI made it, and how often it was opened", why: "To show it on the cub's page, until you hide or delete it, let the cub go, or delete your account.", where: "raised_things" },
          { what: `${brand.token.symbol} spent on food for a cub: the wallet that paid, the amount, what it was worth and the transaction, and for two days a keyed hash of the IP address that opened the payment`, why: "To recognize the payment, to show the shortened address of whoever fed it, and to limit how many payments one visitor can have open. The IP address cannot be read back from the hash.", where: "raised_orders" },
          { what: "Ideas you send to The Den, and what became of them", why: "To make a game from them. An idea is shown on the public page without your name. Removed when you delete your account.", where: "den_ideas" },
          { what: `${brand.token.symbol} you put behind an idea: the amount, what it was worth, and the transaction`, why: "To recognize the payment, and to give back its worth as credit if the game cannot be made.", where: "den_orders" },
          { what: "Games made in The Den, each with the idea it came from and how often it was played", why: "To let anyone play them. A game carries no name, and stays online after the account that sent the idea is deleted.", where: "den_games" },
          { what: "Plans you bought: which one, for which computer, its price and its dates", why: "To bill them and to remind you before one renews.", where: "plans" },
          { what: "That a race or a crew of agents is running, on which computer and with how many agents", why: "To tell you when it is done, and deleted then. The task and the code stay on your computer.", where: "races" },
          { what: "The secrets you save, encrypted", why: "So your computers can have them. Never shown again, and removed when you remove them or delete your account.", where: "user_secrets" },
          { what: "Your GitHub name and an encrypted key, if you connect GitHub", why: "To list, clone and push the repos you chose. Removed when you disconnect or delete your account.", where: "github_links" },
          { what: "If you take the Free plan: keyed hashes of your email address and your IP address, and the time", why: "So each person has it once. The addresses cannot be read back from the hashes. Kept after you delete your account.", where: "free_claims" },
          { what: "The domains you add", why: "So visitors reach the right computer. Removed when you remove them or delete your account.", where: "custom_domains" },
          { what: "A hash of each sign-in link", why: "To check the link once and expire it. The link itself is never stored.", where: "login_tokens.token_hash" },
        ],
      },
      {
        heading: "What is not collected",
        body: [
          "The contents of your repositories are not inspected for any purpose other than running the machine you asked for.",
          "Model conversations happen between you and the agent provider you sign into; they are not resold or mined here.",
          "What you ask the free AI in Make, Point, Crew or Work from Telegram, and in all but Make also the code it reads, goes from your computer to OpenCode and the provider of the free model it uses. OpenCode says these providers do not train on it, and that one of them keeps requests for 30 days. Do not write anything private in it, and leave the free AI out of work on private code.",
          "What you and visitors say to your Cubit, and what you teach it, passes through this service to your computer and back. It is answered there, goes to no AI company, and is not written to this service's database or logs. The newest questions of visitors are kept on your computer for you to read, and its page tells them so. To get the model it starts from, your computer downloads a file from Hugging Face.",
          "What a cub you raise is told before it makes something, its notebook included, goes to the AI you chose for it: Claude Code, Codex, or the free AI in the way described above. Its name, what it loves and the words of everything it makes also go to Anthropic, whose AI model Claude checks that they are fit for everyone before others can see them. Anthropic says it does not train on what comes in this way and deletes it within 30 days, or keeps it longer if it has to enforce its usage policy.",
          "In Point, a script this service adds to your site while you look at it there describes the part you click to your computer: its words, its look and the file it is written in. That description and what you ask stay on your computer, and go to the agent you chose. They are not written to this service's database.",
          "An idea you send to The Den goes to Anthropic, because the cubs are its AI model Claude. Anthropic says it does not train on what comes in this way and deletes it within 30 days, or keeps it longer if it has to enforce its usage policy. The idea is public anyway, so write nothing private in it.",
          "If you switch on Backup agent and it hands a conversation over, a summary of that conversation goes from your computer to the company behind the agent that goes on: Anthropic, OpenAI, or OpenCode and the provider of a free model. The summary stays on your computer and is not written to this service's database.",
          "If you switch on Work from Telegram, what you write to the bot, the files you send it and the answers pass through Telegram and this service, and go to the agent you chose on your computer. They are not written to this service's database or logs. Chats with a bot are not end-to-end encrypted, so Telegram can read them.",
          "What a terminal shows is passed to your browser, and to your Telegram chat if you let it give your agents work. It is not written to this service's database.",
        ],
      },
      {
        heading: "How long it is kept",
        body: [
          "Machine data is kept while the account exists. Deleting a computer deletes its disk.",
          "Billing records are kept, because they are the record of what was owed and what was paid.",
          "Deleting your account removes every machine and every file on it, and replaces your email address, display name and sign-in identifier with placeholders. The account can no longer be used to sign in.",
          "If the account was ever blocked, the record of that decision stays, attached to a row that no longer names you. The money trail stays too: grants, top-ups, usage and refunds, now attached to a row that no longer names you. For a USDC payment signed with a wallet, that includes the wallet's address. It is kept because those rows are the record that proves what was owed and what was paid. Deleting them would destroy an accounting record, not protect a person.",
        ],
      },
      {
        heading: "Your rights",
        body: [
          "You can delete your account yourself, from Settings in the app. That removes every computer and every file on it, as described above.",
          "Files on a computer can be downloaded from its Files page at any time while it exists.",
          ...(brand.contactEmail ? [`For anything else about your data, write to ${brand.contactEmail}.`] : []),
        ],
      },
      {
        heading: "Cookies and measurement",
        body: [
          "A session cookie is required to stay signed in. It is not used for advertising.",
          "No advertising or third-party tracking scripts are used on this site.",
        ],
      },
    ],
  },
  terms: {
    title: "Terms",
    description: "What you agree to when you use this service: acceptable use, billing, availability and ending it.",
    lead: "What you agree to when you create an account, what is expected of you, and what happens when credit runs out.",
    sections: [
      {
        heading: "Who provides it",
        body: [
          `The service is provided under the name ${brand.legalName} at usecubs.com.${brand.contactEmail ? ` Contact: ${brand.contactEmail}.` : ""}`,
        ],
      },
      {
        heading: "The service",
        body: [
          "A hosted Linux computer you size once, billed as prepaid credit consumed per second while it runs.",
          "Agent and model usage is billed by the providers you sign into, not by this service.",
        ],
      },
      {
        heading: "Your account and acceptable use",
        body: [
          "One person per account. You are responsible for activity under your account.",
          "No using the machine to attack others, mine cryptocurrency, send unsolicited bulk messages, host material that is illegal in the operating jurisdiction, or evade a provider's terms.",
          "Resource use must be proportionate. A computer that is abused can be paused.",
          "A race you share by link is yours to answer for. Share only what you may publish. We can take a shared page offline if it breaks these rules.",
          "The same goes for a page you put online with Make, whichever AI wrote it. It must not pretend to be another person, company or service, or ask people for passwords, recovery phrases or payment details.",
          "And for an idea you send to The Den. You must be 18 or older to send one. Anyone may read it, and anyone may play, change and use the game that is made from it. AI looks at every idea first, and we can take an idea or a game away.",
          "And for a Cubit whose page you open to visitors. You answer for its name, its greeting and what you teach it. It must not pretend to be another person, company or service, or ask visitors for passwords, recovery phrases or payment details. We can close its page.",
          "And for a cub you raise. You must be 18 or older to raise one. You answer for its name, for what you teach it and for what its page shows, whichever AI it thinks with. An AI looks at its name and at everything it makes before others can see it, and we can take a page or anything on it down.",
          "An account that breaks these rules can be blocked. It then cannot sign in or use its API keys, and its computers are paused. A person decides this, not a program.",
          ...(brand.contactEmail ? [`If your account was blocked by mistake, write to ${brand.contactEmail}.`] : []),
        ],
      },
      {
        heading: "Billing and credit",
        body: [
          `Credit is prepaid and consumed per second. It does not expire: an unused balance stays on the account until computers use it. The smallest top-up is $${brand.pricing.minTopupUsd}.`,
          `When the balance reaches zero the machine pauses, and it does not resume by itself. A paused machine still bills for its disk, so a machine with no credit is deleted with its files ${brand.pricing.unpaidGraceHours} hours after the credit ran out.`,
          "Monthly figures for paying by the second are estimates over 730 hours of running. A plan is a fixed price for one computer, or for the Plus features, for 1, 3 or 6 months.",
          `A plan is paid from credit when you choose it and again when it renews. We email you ${brand.pricing.plans.reminderDays} days before, with the price. You can turn renewal off at any time, and the plan then runs to its end. If the credit is not enough when it should renew, the plan ends and its computer is billed per second again.`,
          `Credit bought with ${brand.token.symbol}, gifts and rewards do not pay for plans. What a plan costs is not refunded when you stop early.`,
          `${brand.token.symbol} you put behind an idea in The Den cannot be returned, because half of them are burned. If the cubs cannot make the game in two tries, what they were worth when you sent them is added to your account as credit.`,
          `${brand.token.symbol} spent on food for a cub is a gift to whoever raises it and cannot be returned, because half of it is burned. What the other half was worth when the payment was opened is added as credit to the account that raises the cub.`,
          "A cub you allow to turn its computer on does so for its meals. The computer is billed for that time like for any other.",
          "Purchases of credit are final and are not refunded. The refund policy explains the exceptions.",
        ],
      },
      {
        heading: "Availability and liability",
        body: [
          "No availability target is promised. A computer runs on a server at a cloud provider and can fail or be unreachable.",
          "The service is provided as it is. Keep what matters in Git, or download it from the Files page.",
        ],
      },
      {
        heading: "Ending the agreement",
        body: [
          "You can delete a computer, or your account, at any time. Deleting a computer deletes its disk. Deleting your account also removes any credit left on it.",
          "A computer whose credit has run out is deleted after the grace period in the billing section above.",
        ],
      },
    ],
  },
  legal: {
    title: "Legal",
    description: "The service, and where its documents live.",
    lead: "What this service is, and where its documents live.",
    sections: [
      {
        heading: "The service",
        body: [
          `${brand.name} is a hosted computer for running coding agents, billed from prepaid credit.`,
          `It is operated under the name ${brand.legalName} at usecubs.com.`,
        ],
      },
      {
        heading: "Contact",
        body: [
          ...(brand.contactEmail ? [`Questions about your account, billing or privacy: ${brand.contactEmail}.`] : ["Questions are answered from inside the app."]),
        ],
      },
      {
        heading: "Documents",
        body: [
          "The privacy policy, the terms of service and the refund policy, linked in the footer of every page.",
        ],
      },
    ],
  },
  refunds: {
    title: "Refunds",
    description: "Purchases of credit are final. What that covers, and what is fixed when a payment goes wrong.",
    lead: "Credit you buy is final and is not refunded. This page says what that covers and what happens when a payment goes wrong on our side.",
    sections: [
      {
        heading: "Purchases are final",
        body: [
          "Credit is prepaid and does not expire, so an unused balance stays on your account until your computers use it. Because of that, purchases of credit are final and are not refunded, in whole or in part, whether the credit has been used or not.",
          "Deleting a computer or your account does not turn the credit left on it into a refund.",
        ],
      },
      {
        heading: "When a payment goes wrong",
        body: [
          `If you were charged twice for the same top-up, or you paid and no credit arrived, write to ${brand.contactEmail || "us from inside the app"} with the date and the amount. The payment is checked, and either the missing credit is added or the duplicate charge is returned.`,
        ],
      },
      {
        heading: "Disputed payments",
        body: [
          "If a payment is disputed with your bank or card issuer, the credit it bought is taken back from your balance, even if it has already been used.",
        ],
      },
      {
        heading: "Your rights under law",
        body: [
          "Nothing on this page removes a right to a refund that the law of your country gives you and that cannot be waived.",
        ],
      },
    ],
  },
};

export type DocKind = Kind;
export { docs };
