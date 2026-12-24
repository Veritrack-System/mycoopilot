import {
  ArrowRightIcon,
  CircleHelpIcon,
  GlobeIcon,
  LinkIcon,
  MailIcon,
  MegaphoneIcon,
  MonitorIcon,
  SearchIcon,
  SmartphoneIcon,
  SparklesIcon,
  TabletIcon,
  UsersIcon,
  type LucideIcon,
} from "lucide-react";
import { memo } from "react";

import { sourceRule, type SourceChannel } from "@/lib/analytics/sources";

/*
 * Small marks beside breakdown labels. Each is decorative: the label next to it
 * carries the name, so screen readers skip the mark. Logos and flags are files in
 * public/icons that load only when their row is on screen.
 */

/** Flags in public/icons/flags (flag-icons, rendered to 48x36 PNG). */
const FLAGS = new Set(
  (
    "AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS " +
    "BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CP CR CU CV CW CX CY CZ DE DG DJ DK DM DO DZ " +
    "EC EE EG EH ER ES ET EU FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW " +
    "GY HK HM HN HR HT HU IC ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY " +
    "KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW " +
    "MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PC PE PF PG PH PK PL PM PN PR PS PT PW PY QA " +
    "RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ " +
    "TK TL TM TN TO TR TT TV TW TZ UA UG UM UN US UY UZ VA VC VE VG VI VN VU WF WS XK YE YT ZA ZM ZW"
  ).split(" "),
);

/** Logos drawn in a single colour, tinted to the text colour so they show in dark mode. */
const MONO_LOGOS = new Set(["apple", "chatgpt", "x"]);

const BROWSER_LOGOS: Record<string, string> = {
  Chrome: "chrome",
  Safari: "safari",
  Firefox: "firefox",
  Edge: "edge",
  Opera: "opera",
  Brave: "brave",
};

const SYSTEM_LOGOS: Record<string, string> = {
  Windows: "windows",
  macOS: "apple",
  iOS: "apple",
  Android: "android",
  Linux: "linux",
  ChromeOS: "chrome",
};

const DEVICE_GLYPHS: Record<string, LucideIcon> = {
  desktop: MonitorIcon,
  mobile: SmartphoneIcon,
  tablet: TabletIcon,
};

const CHANNEL_GLYPHS: Record<string, LucideIcon> = {
  Search: SearchIcon,
  Social: UsersIcon,
  AI: SparklesIcon,
  Email: MailIcon,
  Paid: MegaphoneIcon,
  Direct: ArrowRightIcon,
  Referral: LinkIcon,
} satisfies Record<SourceChannel | "Email" | "Paid" | "Direct" | "Referral", LucideIcon>;

function Glyph({ icon: Icon }: { icon: LucideIcon }) {
  return <Icon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />;
}

function Logo({ name }: { name: string }) {
  const src = `/icons/brands/${name}.svg`;
  if (MONO_LOGOS.has(name)) {
    const mask = `url(${src}) center / contain no-repeat`;
    return <span aria-hidden="true" className="size-4 shrink-0 bg-foreground" style={{ mask, WebkitMask: mask }} />;
  }
  return (
    <img
      src={src}
      alt=""
      aria-hidden="true"
      width={16}
      height={16}
      loading="lazy"
      decoding="async"
      className="size-4 shrink-0 object-contain"
    />
  );
}

/** A country's flag from its two-letter code, or a globe when it is unknown. */
export const CountryFlag = memo(function CountryFlag({ code }: { code: string }) {
  if (!FLAGS.has(code)) return <Glyph icon={GlobeIcon} />;
  return (
    <img
      src={`/icons/flags/${code.toLowerCase()}.png`}
      alt=""
      aria-hidden="true"
      width={16}
      height={12}
      loading="lazy"
      decoding="async"
      className="h-3 w-4 shrink-0 rounded-xs object-cover ring-1 ring-border"
    />
  );
});

export const DeviceIcon = memo(function DeviceIcon({ device }: { device: string }) {
  return <Glyph icon={DEVICE_GLYPHS[device] ?? CircleHelpIcon} />;
});

export const BrowserIcon = memo(function BrowserIcon({ browser }: { browser: string }) {
  const logo = BROWSER_LOGOS[browser];
  return logo ? <Logo name={logo} /> : <Glyph icon={GlobeIcon} />;
});

export const SystemIcon = memo(function SystemIcon({ system }: { system: string }) {
  const logo = SYSTEM_LOGOS[system];
  return logo ? <Logo name={logo} /> : <Glyph icon={CircleHelpIcon} />;
});

export const ChannelIcon = memo(function ChannelIcon({ channel }: { channel: string }) {
  return <Glyph icon={CHANNEL_GLYPHS[channel] ?? LinkIcon} />;
});

/**
 * A source's logo. Takes a label the server applied ("Google"), a raw referrer
 * host ("www.linkedin.com") or "" / "Direct / none" for direct visits.
 */
export const SourceIcon = memo(function SourceIcon({ source }: { source: string }) {
  if (!source || source === "Direct / none") return <ChannelIcon channel="Direct" />;
  const rule = sourceRule(source);
  if (rule?.logo) return <Logo name={rule.logo} />;
  return <ChannelIcon channel={rule?.channel ?? "Referral"} />;
});
