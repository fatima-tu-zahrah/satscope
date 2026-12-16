// Lookup tables that turn catalog codes into readable text.

const OWNERS = {
  US: ["United States", "US"], PRC: ["China", "CN"], CIS: ["Russia / former USSR", "RU"],
  UK: ["United Kingdom", "GB"], JPN: ["Japan", "JP"], IND: ["India", "IN"], ISRO: ["India (ISRO)", "IN"],
  FR: ["France", "FR"], GER: ["Germany", "DE"], IT: ["Italy", "IT"], SPN: ["Spain", "ES"],
  CA: ["Canada", "CA"], AUS: ["Australia", "AU"], NZ: ["New Zealand", "NZ"], BRAZ: ["Brazil", "BR"],
  ARGN: ["Argentina", "AR"], MEX: ["Mexico", "MX"], CHLE: ["Chile", "CL"], PERU: ["Peru", "PE"],
  COL: ["Colombia", "CO"], VENZ: ["Venezuela", "VE"], BOL: ["Bolivia", "BO"], ECU: ["Ecuador", "EC"],
  URY: ["Uruguay", "UY"], PRY: ["Paraguay", "PY"], GUAT: ["Guatemala", "GT"], CRI: ["Costa Rica", "CR"],
  SKOR: ["South Korea", "KR"], NKOR: ["North Korea", "KP"], ROC: ["Taiwan", "TW"], PAKI: ["Pakistan", "PK"],
  BGD: ["Bangladesh", "BD"], NPL: ["Nepal", "NP"], LKA: ["Sri Lanka", "LK"], BHUT: ["Bhutan", "BT"],
  INDO: ["Indonesia", "ID"], MALA: ["Malaysia", "MY"], SING: ["Singapore", "SG"], THAI: ["Thailand", "TH"],
  VTNM: ["Vietnam", "VN"], RP: ["Philippines", "PH"], LAOS: ["Laos", "LA"], MMR: ["Myanmar", "MM"],
  MNG: ["Mongolia", "MN"], KAZ: ["Kazakhstan", "KZ"], AZER: ["Azerbaijan", "AZ"], TURK: ["Turkey", "TR"],
  IRAN: ["Iran", "IR"], IRAQ: ["Iraq", "IQ"], ISRA: ["Israel", "IL"], JOR: ["Jordan", "JO"],
  SAUD: ["Saudi Arabia", "SA"], UAE: ["United Arab Emirates", "AE"], QAT: ["Qatar", "QA"], EGYP: ["Egypt", "EG"],
  ALG: ["Algeria", "DZ"], MA: ["Morocco", "MA"], TUN: ["Tunisia", "TN"], NIG: ["Nigeria", "NG"],
  GHA: ["Ghana", "GH"], KEN: ["Kenya", "KE"], ETH: ["Ethiopia", "ET"], SAFR: ["South Africa", "ZA"],
  ANG: ["Angola", "AO"], RWA: ["Rwanda", "RW"], SDN: ["Sudan", "SD"], SEN: ["Senegal", "SN"],
  ZWE: ["Zimbabwe", "ZW"], MUS: ["Mauritius", "MU"], DJI: ["Djibouti", "DJ"], UGA: ["Uganda", "UG"], KWT: ["Kuwait", "KW"], BHR: ["Bahrain", "BH"], BWA: ["Botswana", "BW"],
  HRV: ["Croatia", "HR"], MNE: ["Montenegro", "ME"],
  NETH: ["Netherlands", "NL"], BEL: ["Belgium", "BE"], LUXE: ["Luxembourg", "LU"], SWTZ: ["Switzerland", "CH"],
  ASRA: ["Austria", "AT"], SWED: ["Sweden", "SE"], NOR: ["Norway", "NO"], DEN: ["Denmark", "DK"],
  FIN: ["Finland", "FI"], EST: ["Estonia", "EE"], LTU: ["Lithuania", "LT"], LATV: ["Latvia", "LV"],
  POL: ["Poland", "PL"], CZCH: ["Czechia", "CZ"], SVK: ["Slovakia", "SK"], HUN: ["Hungary", "HU"],
  ROM: ["Romania", "RO"], BUL: ["Bulgaria", "BG"], GREC: ["Greece", "GR"], POR: ["Portugal", "PT"],
  IRL: ["Ireland", "IE"], SVN: ["Slovenia", "SI"], UKR: ["Ukraine", "UA"], BELA: ["Belarus", "BY"],
  VAT: ["Vatican City", "VA"], BERM: ["Bermuda", "BM"], TMMC: ["Turkmenistan / Monaco", "TM"],
  ESA: ["European Space Agency", "EU"], ESRO: ["European Space Research Org.", "EU"],
  EUME: ["EUMETSAT (Europe)", "EU"], EUTE: ["Eutelsat (Europe)", "EU"], ISS: ["International Space Station partners", ""],
  ITSO: ["Intelsat", ""], IM: ["Inmarsat", ""], SES: ["SES (Luxembourg)", "LU"], GLOB: ["Globalstar", "US"],
  IRID: ["Iridium", "US"], ORB: ["ORBCOMM", "US"], O3B: ["O3b Networks", ""], NICO: ["New ICO", ""],
  AB: ["Arabsat", ""], AC: ["AsiaSat", ""], ABS: ["Asia Broadcast Satellite", ""], RASC: ["RascomStar", ""],
  NATO: ["NATO", ""], SEAL: ["Sea Launch", ""], FGER: ["France / Germany", "EU"], FRIT: ["France / Italy", "EU"],
  CHBZ: ["China / Brazil", "CN"], USBZ: ["United States / Brazil", "US"], PRES: ["China / ESA", "CN"],
  STCT: ["Singapore / Taiwan", "SG"], SGJP: ["Singapore / Japan", "SG"], GRSA: ["Greece / Saudi Arabia", "GR"],
  TBD: ["To be determined", ""], UNK: ["Unknown", ""],
};

const SITES = {
  AFETR: "Cape Canaveral / Kennedy Space Center, Florida, USA",
  AFWTR: "Vandenberg Space Force Base, California, USA",
  WLPIS: "Wallops Island, Virginia, USA",
  KODAK: "Pacific Spaceport Complex, Kodiak, Alaska, USA",
  ERAS: "Air launch over the Atlantic (Eastern Range), USA",
  WRAS: "Air launch over the Pacific (Western Range), USA",
  CAS: "Air launch near the Canary Islands, Spain",
  KWAJ: "Kwajalein Atoll (Reagan Test Site), Marshall Islands",
  RLLB: "Rocket Lab Launch Complex 1, Mahia, New Zealand",
  TYMSC: "Baikonur Cosmodrome, Kazakhstan",
  PLMSC: "Plesetsk Cosmodrome, Russia",
  VOSTO: "Vostochny Cosmodrome, Russia",
  KYMSC: "Kapustin Yar, Russia",
  DLS: "Dombarovsky (Yasny), Russia",
  SVOBO: "Svobodny Cosmodrome, Russia",
  SADOL: "Submarine launch, Barents Sea",
  SEAL: "Sea Launch platform, Pacific Ocean",
  FRGUI: "Guiana Space Centre, Kourou, French Guiana",
  HGSTR: "Hammaguir, Algeria",
  JSC: "Jiuquan Satellite Launch Center, China",
  TAISC: "Taiyuan Satellite Launch Center, China",
  XICLF: "Xichang Satellite Launch Center, China",
  WSC: "Wenchang Space Launch Site, China",
  YSLA: "Sea launch, Yellow Sea, China",
  SRILR: "Satish Dhawan Space Centre, Sriharikota, India",
  TANSC: "Tanegashima Space Center, Japan",
  KSCUT: "Uchinoura Space Center, Japan",
  NSC: "Naro Space Center, South Korea",
  YUN: "Sohae (Yunsong), North Korea",
  SEMLS: "Semnan Space Center, Iran",
  SMTS: "Shahroud, Iran",
  YAVNE: "Palmachim Air Base, Israel",
  WOMRA: "Woomera, Australia",
  SNMLP: "San Marco platform, Kenya",
  ALCLC: "Alcântara Launch Center, Brazil",
};

const OBJECT_TYPES = { PAY: "Satellite (payload)", "R/B": "Rocket body", DEB: "Debris", UNK: "Unknown object" };
const OPS = {
  "+": "Operational", "-": "Not operational", P: "Partly operational", B: "Backup",
  S: "Spare", X: "Extended mission", D: "Decayed", "?": "Unknown",
};

// Groups shown in the filter. Order matters: first match wins.
const GROUPS = [
  { id: "station", label: "Space stations", color: "#ffd166", re: /^(ISS|CSS|TIANHE|WENTIAN|MENGTIAN|TIANGONG)\b|\(ZARYA\)|\(NAUKA\)/ },
  { id: "starlink", label: "Starlink", color: "#5c7cfa", re: /^STARLINK/ },
  { id: "oneweb", label: "OneWeb", color: "#22b8cf", re: /^ONEWEB/ },
  { id: "mega", label: "Other big constellations", color: "#9775fa", re: /KUIPER|QIANFAN|^G60|GUOWANG|^HULIANWANG|^SATNET/ },
  { id: "nav", label: "Navigation (GPS etc.)", color: "#51cf66", re: /GPS|NAVSTAR|GLONASS|GALILEO|GSAT0|BEIDOU|IRNSS|NVS-|QZS|MICHIBIKI/ },
  { id: "weather", label: "Weather", color: "#ff922b", re: /^NOAA|GOES|METEOR|METOP|FENGYUN|FY-|HIMAWARI|METEOSAT|MTG-|ELEKTRO|DMSP|SUOMI|JPSS|INSAT-3D|GK-2A|GEO-KOMPSAT/ },
  { id: "earth", label: "Earth imaging", color: "#94d82d", re: /LANDSAT|SENTINEL|TERRA|AQUA|WORLDVIEW|FLOCK|SKYSAT|JILIN|PLEIADES|SPOT |CARTOSAT|RESOURCESAT|GAOFEN|ICEYE|CAPELLA|RADARSAT|LEMUR|SWOT|ICESAT|GRACE/ },
  { id: "science", label: "Science & space telescopes", color: "#f783ac", re: /^HST$|HUBBLE|CHANDRA|SWIFT|FERMI|NUSTAR|TESS|XMM|INTEGRAL|GAIA|NICER|IXPE|EINSTEIN PROBE|SVOM|CSST/ },
  { id: "comms", label: "Communications", color: "#adb5bd", re: /IRIDIUM|GLOBALSTAR|ORBCOMM|INTELSAT|SES|EUTELSAT|INMARSAT|VIASAT|ECHOSTAR|SIRIUS|XM-|TELSTAR|AMAZONAS|HISPASAT|ASTRA|THURAYA|ARABSAT|CHINASAT|APSTAR|ASIASAT|TDRS|NILESAT|TURKSAT|PAKSAT|GSAT|YAMAL|EXPRESS|LUCH|SKYNET|WGS|MUOS|AEHF/ },
];
const OTHER_GROUP = { id: "other", label: "Other", color: "#e9ecef" };

const ORBITS = {
  LEO: { label: "Low Earth orbit (LEO)", desc: "under ~2,000 km, circles Earth in about 90–120 minutes" },
  MEO: { label: "Medium Earth orbit (MEO)", desc: "between LEO and GEO — where GPS satellites live" },
  GEO: { label: "Geostationary (GEO)", desc: "~35,786 km up, stays fixed over one spot on the equator" },
  HEO: { label: "Highly elliptical (HEO)", desc: "a stretched orbit that swings far out and back in" },
};

function ownerInfo(code) {
  if (!code) return { name: "Unknown", flag: "" };
  const o = OWNERS[code];
  const name = o ? o[0] : code;
  const iso = o ? o[1] : "";
  return { name, flag: iso && iso.length === 2 ? flagEmoji(iso) : "" };
}
function flagEmoji(iso) {
  return String.fromCodePoint(...[...iso.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
}
function groupOf(name) {
  for (const g of GROUPS) if (g.re.test(name)) return g;
  return OTHER_GROUP;
}
