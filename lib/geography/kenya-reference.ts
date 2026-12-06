/** Offline Kenya geography reference data. See docs/geography-reference-data.md for provenance. */
export const KENYA_GEOGRAPHY_SOURCE_VERSION = "KE-ADMIN-REFERENCE-2026-12-v1";
export const KENYA_REGIONS = [
  {
    "code": "NBI",
    "name": "Nairobi"
  },
  {
    "code": "CEN",
    "name": "Central"
  },
  {
    "code": "CST",
    "name": "Coast"
  },
  {
    "code": "EST",
    "name": "Eastern"
  },
  {
    "code": "NEA",
    "name": "North Eastern"
  },
  {
    "code": "NYZ",
    "name": "Nyanza"
  },
  {
    "code": "RFT",
    "name": "Rift Valley"
  },
  {
    "code": "WST",
    "name": "Western"
  }
] as const;
export const KENYA_COUNTIES = [
  {
    "code": "001",
    "name": "Mombasa",
    "regionCode": "CST"
  },
  {
    "code": "002",
    "name": "Kwale",
    "regionCode": "CST"
  },
  {
    "code": "003",
    "name": "Kilifi",
    "regionCode": "CST"
  },
  {
    "code": "004",
    "name": "Tana River",
    "regionCode": "CST"
  },
  {
    "code": "005",
    "name": "Lamu",
    "regionCode": "CST"
  },
  {
    "code": "006",
    "name": "Taita/Taveta",
    "regionCode": "CST"
  },
  {
    "code": "007",
    "name": "Garissa",
    "regionCode": "NEA"
  },
  {
    "code": "008",
    "name": "Wajir",
    "regionCode": "NEA"
  },
  {
    "code": "009",
    "name": "Mandera",
    "regionCode": "NEA"
  },
  {
    "code": "010",
    "name": "Marsabit",
    "regionCode": "EST"
  },
  {
    "code": "011",
    "name": "Isiolo",
    "regionCode": "EST"
  },
  {
    "code": "012",
    "name": "Meru",
    "regionCode": "EST"
  },
  {
    "code": "013",
    "name": "Tharaka-Nithi",
    "regionCode": "EST"
  },
  {
    "code": "014",
    "name": "Embu",
    "regionCode": "EST"
  },
  {
    "code": "015",
    "name": "Kitui",
    "regionCode": "EST"
  },
  {
    "code": "016",
    "name": "Machakos",
    "regionCode": "EST"
  },
  {
    "code": "017",
    "name": "Makueni",
    "regionCode": "EST"
  },
  {
    "code": "018",
    "name": "Nyandarua",
    "regionCode": "CEN"
  },
  {
    "code": "019",
    "name": "Nyeri",
    "regionCode": "CEN"
  },
  {
    "code": "020",
    "name": "Kirinyaga",
    "regionCode": "CEN"
  },
  {
    "code": "021",
    "name": "Murang'a",
    "regionCode": "CEN"
  },
  {
    "code": "022",
    "name": "Kiambu",
    "regionCode": "CEN"
  },
  {
    "code": "023",
    "name": "Turkana",
    "regionCode": "RFT"
  },
  {
    "code": "024",
    "name": "West Pokot",
    "regionCode": "RFT"
  },
  {
    "code": "025",
    "name": "Samburu",
    "regionCode": "RFT"
  },
  {
    "code": "026",
    "name": "Trans Nzoia",
    "regionCode": "RFT"
  },
  {
    "code": "027",
    "name": "Uasin Gishu",
    "regionCode": "RFT"
  },
  {
    "code": "028",
    "name": "Elgeyo/Marakwet",
    "regionCode": "RFT"
  },
  {
    "code": "029",
    "name": "Nandi",
    "regionCode": "RFT"
  },
  {
    "code": "030",
    "name": "Baringo",
    "regionCode": "RFT"
  },
  {
    "code": "031",
    "name": "Laikipia",
    "regionCode": "RFT"
  },
  {
    "code": "032",
    "name": "Nakuru",
    "regionCode": "RFT"
  },
  {
    "code": "033",
    "name": "Narok",
    "regionCode": "RFT"
  },
  {
    "code": "034",
    "name": "Kajiado",
    "regionCode": "RFT"
  },
  {
    "code": "035",
    "name": "Kericho",
    "regionCode": "RFT"
  },
  {
    "code": "036",
    "name": "Bomet",
    "regionCode": "RFT"
  },
  {
    "code": "037",
    "name": "Kakamega",
    "regionCode": "WST"
  },
  {
    "code": "038",
    "name": "Vihiga",
    "regionCode": "WST"
  },
  {
    "code": "039",
    "name": "Bungoma",
    "regionCode": "WST"
  },
  {
    "code": "040",
    "name": "Busia",
    "regionCode": "WST"
  },
  {
    "code": "041",
    "name": "Siaya",
    "regionCode": "NYZ"
  },
  {
    "code": "042",
    "name": "Kisumu",
    "regionCode": "NYZ"
  },
  {
    "code": "043",
    "name": "Homa Bay",
    "regionCode": "NYZ"
  },
  {
    "code": "044",
    "name": "Migori",
    "regionCode": "NYZ"
  },
  {
    "code": "045",
    "name": "Kisii",
    "regionCode": "NYZ"
  },
  {
    "code": "046",
    "name": "Nyamira",
    "regionCode": "NYZ"
  },
  {
    "code": "047",
    "name": "Nairobi City",
    "regionCode": "NBI"
  }
] as const;
export const KENYA_SUBCOUNTIES = [
  {
    "code": "KE-SC-001-CHANGAMWE",
    "name": "Changamwe",
    "countyCode": "001"
  },
  {
    "code": "KE-SC-001-JOMVU",
    "name": "Jomvu",
    "countyCode": "001"
  },
  {
    "code": "KE-SC-001-KISAUNI",
    "name": "Kisauni",
    "countyCode": "001"
  },
  {
    "code": "KE-SC-001-LIKONI",
    "name": "Likoni",
    "countyCode": "001"
  },
  {
    "code": "KE-SC-001-MVITA",
    "name": "Mvita",
    "countyCode": "001"
  },
  {
    "code": "KE-SC-001-NYALI",
    "name": "Nyali",
    "countyCode": "001"
  },
  {
    "code": "KE-SC-002-KINANGO",
    "name": "Kinango",
    "countyCode": "002"
  },
  {
    "code": "KE-SC-002-LUNGA-LUNGA",
    "name": "Lunga Lunga",
    "countyCode": "002"
  },
  {
    "code": "KE-SC-002-MATUGA",
    "name": "Matuga",
    "countyCode": "002"
  },
  {
    "code": "KE-SC-002-MSAMBWENI",
    "name": "Msambweni",
    "countyCode": "002"
  },
  {
    "code": "KE-SC-003-GANZE",
    "name": "Ganze",
    "countyCode": "003"
  },
  {
    "code": "KE-SC-003-KALOLENI",
    "name": "Kaloleni",
    "countyCode": "003"
  },
  {
    "code": "KE-SC-003-KILIFI-NORTH",
    "name": "Kilifi North",
    "countyCode": "003"
  },
  {
    "code": "KE-SC-003-KILIFI-SOUTH",
    "name": "Kilifi South",
    "countyCode": "003"
  },
  {
    "code": "KE-SC-003-MAGARINI",
    "name": "Magarini",
    "countyCode": "003"
  },
  {
    "code": "KE-SC-003-MALINDI",
    "name": "Malindi",
    "countyCode": "003"
  },
  {
    "code": "KE-SC-003-RABAI",
    "name": "Rabai",
    "countyCode": "003"
  },
  {
    "code": "KE-SC-004-BURA",
    "name": "Bura",
    "countyCode": "004"
  },
  {
    "code": "KE-SC-004-GALOLE",
    "name": "Galole",
    "countyCode": "004"
  },
  {
    "code": "KE-SC-004-GARSEN",
    "name": "Garsen",
    "countyCode": "004"
  },
  {
    "code": "KE-SC-005-LAMU-EAST",
    "name": "LAMU EAST",
    "countyCode": "005"
  },
  {
    "code": "KE-SC-005-LAMU-WEST",
    "name": "LAMU WEST",
    "countyCode": "005"
  },
  {
    "code": "KE-SC-006-MWATATE",
    "name": "Mwatate",
    "countyCode": "006"
  },
  {
    "code": "KE-SC-006-TAVETA",
    "name": "Taveta",
    "countyCode": "006"
  },
  {
    "code": "KE-SC-006-VOI",
    "name": "Voi",
    "countyCode": "006"
  },
  {
    "code": "KE-SC-006-WUNDANYI",
    "name": "Wundanyi",
    "countyCode": "006"
  },
  {
    "code": "KE-SC-007-BALAMBALA",
    "name": "Balambala",
    "countyCode": "007"
  },
  {
    "code": "KE-SC-007-DADAAB",
    "name": "Dadaab",
    "countyCode": "007"
  },
  {
    "code": "KE-SC-007-FAFI",
    "name": "Fafi",
    "countyCode": "007"
  },
  {
    "code": "KE-SC-007-GARISSA",
    "name": "Garissa",
    "countyCode": "007"
  },
  {
    "code": "KE-SC-007-HULUGHO",
    "name": "Hulugho",
    "countyCode": "007"
  },
  {
    "code": "KE-SC-007-IJARA",
    "name": "Ijara",
    "countyCode": "007"
  },
  {
    "code": "KE-SC-007-LAGDERA",
    "name": "Lagdera",
    "countyCode": "007"
  },
  {
    "code": "KE-SC-008-ELDAS",
    "name": "Eldas",
    "countyCode": "008"
  },
  {
    "code": "KE-SC-008-TARBAJ",
    "name": "Tarbaj",
    "countyCode": "008"
  },
  {
    "code": "KE-SC-008-WAJIR-EAST",
    "name": "Wajir East",
    "countyCode": "008"
  },
  {
    "code": "KE-SC-008-WAJIR-NORTH",
    "name": "Wajir North",
    "countyCode": "008"
  },
  {
    "code": "KE-SC-008-WAJIR-SOUTH",
    "name": "Wajir South",
    "countyCode": "008"
  },
  {
    "code": "KE-SC-008-WAJIR-WEST",
    "name": "Wajir West",
    "countyCode": "008"
  },
  {
    "code": "KE-SC-009-BANISSA",
    "name": "BANISSA",
    "countyCode": "009"
  },
  {
    "code": "KE-SC-009-LAFEY",
    "name": "LAFEY",
    "countyCode": "009"
  },
  {
    "code": "KE-SC-009-MANDERA-EAST",
    "name": "MANDERA EAST",
    "countyCode": "009"
  },
  {
    "code": "KE-SC-009-MANDERA-NORTH",
    "name": "MANDERA NORTH",
    "countyCode": "009"
  },
  {
    "code": "KE-SC-009-MANDERA-SOUTH",
    "name": "MANDERA SOUTH",
    "countyCode": "009"
  },
  {
    "code": "KE-SC-009-MANDERA-WEST",
    "name": "MANDERA WEST",
    "countyCode": "009"
  },
  {
    "code": "KE-SC-010-LAISAMIS",
    "name": "LAISAMIS",
    "countyCode": "010"
  },
  {
    "code": "KE-SC-010-MOYALE",
    "name": "MOYALE",
    "countyCode": "010"
  },
  {
    "code": "KE-SC-010-NORTH-HORR",
    "name": "NORTH HORR",
    "countyCode": "010"
  },
  {
    "code": "KE-SC-010-SAKU",
    "name": "SAKU",
    "countyCode": "010"
  },
  {
    "code": "KE-SC-011-GARBATULLA",
    "name": "Garbatulla",
    "countyCode": "011"
  },
  {
    "code": "KE-SC-011-ISIOLO",
    "name": "Isiolo",
    "countyCode": "011"
  },
  {
    "code": "KE-SC-011-MERTI",
    "name": "Merti",
    "countyCode": "011"
  },
  {
    "code": "KE-SC-012-BUURI",
    "name": "Buuri",
    "countyCode": "012"
  },
  {
    "code": "KE-SC-012-IGEMBE-CENTRAL",
    "name": "Igembe Central",
    "countyCode": "012"
  },
  {
    "code": "KE-SC-012-IGEMBE-NORTH",
    "name": "Igembe North",
    "countyCode": "012"
  },
  {
    "code": "KE-SC-012-IGEMBE-SOUTH",
    "name": "Igembe South",
    "countyCode": "012"
  },
  {
    "code": "KE-SC-012-IMENTI-CENTRAL",
    "name": "Imenti Central",
    "countyCode": "012"
  },
  {
    "code": "KE-SC-012-IMENTI-NORTH",
    "name": "Imenti North",
    "countyCode": "012"
  },
  {
    "code": "KE-SC-012-IMENTI-SOUTH",
    "name": "Imenti South",
    "countyCode": "012"
  },
  {
    "code": "KE-SC-012-TIGANIA-EAST",
    "name": "Tigania East",
    "countyCode": "012"
  },
  {
    "code": "KE-SC-012-TIGANIA-WEST",
    "name": "Tigania West",
    "countyCode": "012"
  },
  {
    "code": "KE-SC-013-CHUKA",
    "name": "Chuka",
    "countyCode": "013"
  },
  {
    "code": "KE-SC-013-IGAMBANGOMBE",
    "name": "Igambang'ombe",
    "countyCode": "013"
  },
  {
    "code": "KE-SC-013-MUTHAMBI",
    "name": "Muthambi",
    "countyCode": "013"
  },
  {
    "code": "KE-SC-013-MWIMBI",
    "name": "Mwimbi",
    "countyCode": "013"
  },
  {
    "code": "KE-SC-013-THARAKA-NORTH",
    "name": "Tharaka North",
    "countyCode": "013"
  },
  {
    "code": "KE-SC-013-THARAKA-SOUTH",
    "name": "Tharaka South",
    "countyCode": "013"
  },
  {
    "code": "KE-SC-014-MANYATTA",
    "name": "Manyatta",
    "countyCode": "014"
  },
  {
    "code": "KE-SC-014-MBEERE-NORTH",
    "name": "Mbeere North",
    "countyCode": "014"
  },
  {
    "code": "KE-SC-014-MBEERE-SOUTH",
    "name": "Mbeere South",
    "countyCode": "014"
  },
  {
    "code": "KE-SC-014-RUNYENJES",
    "name": "Runyenjes",
    "countyCode": "014"
  },
  {
    "code": "KE-SC-015-KITUI-CENTRAL",
    "name": "Kitui Central",
    "countyCode": "015"
  },
  {
    "code": "KE-SC-015-KITUI-EAST",
    "name": "Kitui East",
    "countyCode": "015"
  },
  {
    "code": "KE-SC-015-KITUI-RURAL",
    "name": "Kitui Rural",
    "countyCode": "015"
  },
  {
    "code": "KE-SC-015-KITUI-SOUTH",
    "name": "Kitui South",
    "countyCode": "015"
  },
  {
    "code": "KE-SC-015-KITUI-WEST",
    "name": "Kitui West",
    "countyCode": "015"
  },
  {
    "code": "KE-SC-015-MWINGI-CENTRAL-SUB-COUNTY",
    "name": "Mwingi Central Sub- County",
    "countyCode": "015"
  },
  {
    "code": "KE-SC-015-MWINGI-NORTH",
    "name": "Mwingi North",
    "countyCode": "015"
  },
  {
    "code": "KE-SC-015-MWINGI-WEST",
    "name": "Mwingi West",
    "countyCode": "015"
  },
  {
    "code": "KE-SC-016-ATHI-RIVER",
    "name": "Athi River",
    "countyCode": "016"
  },
  {
    "code": "KE-SC-016-KANGUNDO",
    "name": "Kangundo",
    "countyCode": "016"
  },
  {
    "code": "KE-SC-016-KATHIANI",
    "name": "Kathiani",
    "countyCode": "016"
  },
  {
    "code": "KE-SC-016-MACHAKOS",
    "name": "Machakos",
    "countyCode": "016"
  },
  {
    "code": "KE-SC-016-MASINGA",
    "name": "Masinga",
    "countyCode": "016"
  },
  {
    "code": "KE-SC-016-MATUNGULU",
    "name": "Matungulu",
    "countyCode": "016"
  },
  {
    "code": "KE-SC-016-MWALA",
    "name": "Mwala",
    "countyCode": "016"
  },
  {
    "code": "KE-SC-016-YATTA",
    "name": "Yatta",
    "countyCode": "016"
  },
  {
    "code": "KE-SC-017-KAITI",
    "name": "Kaiti",
    "countyCode": "017"
  },
  {
    "code": "KE-SC-017-KIBWEZI-EAST",
    "name": "Kibwezi East",
    "countyCode": "017"
  },
  {
    "code": "KE-SC-017-KIBWEZI-WEST",
    "name": "Kibwezi West",
    "countyCode": "017"
  },
  {
    "code": "KE-SC-017-KILOME",
    "name": "Kilome",
    "countyCode": "017"
  },
  {
    "code": "KE-SC-017-MAKUENI",
    "name": "Makueni",
    "countyCode": "017"
  },
  {
    "code": "KE-SC-017-MBOONI",
    "name": "Mbooni",
    "countyCode": "017"
  },
  {
    "code": "KE-SC-018-KINANGOP",
    "name": "Kinangop",
    "countyCode": "018"
  },
  {
    "code": "KE-SC-018-KIPIPIRI",
    "name": "Kipipiri",
    "countyCode": "018"
  },
  {
    "code": "KE-SC-018-NDARAGWA",
    "name": "Ndaragwa",
    "countyCode": "018"
  },
  {
    "code": "KE-SC-018-OLJOROOROK",
    "name": "Oljoroorok",
    "countyCode": "018"
  },
  {
    "code": "KE-SC-018-OLKALOU",
    "name": "Olkalou",
    "countyCode": "018"
  },
  {
    "code": "KE-SC-019-KIENI-EAST",
    "name": "Kieni East",
    "countyCode": "019"
  },
  {
    "code": "KE-SC-019-KIENI-WEST",
    "name": "Kieni West",
    "countyCode": "019"
  },
  {
    "code": "KE-SC-019-MATHIRA-EAST",
    "name": "Mathira East",
    "countyCode": "019"
  },
  {
    "code": "KE-SC-019-MATHIRA-WEST",
    "name": "Mathira West",
    "countyCode": "019"
  },
  {
    "code": "KE-SC-019-MUKURWEINI",
    "name": "Mukurweini",
    "countyCode": "019"
  },
  {
    "code": "KE-SC-019-NYERI-CENTRAL",
    "name": "Nyeri Central",
    "countyCode": "019"
  },
  {
    "code": "KE-SC-019-NYERI-SOUTH",
    "name": "Nyeri South",
    "countyCode": "019"
  },
  {
    "code": "KE-SC-019-TETU",
    "name": "Tetu",
    "countyCode": "019"
  },
  {
    "code": "KE-SC-020-KIRINYAGA-CENTRAL",
    "name": "Kirinyaga Central",
    "countyCode": "020"
  },
  {
    "code": "KE-SC-020-KIRINYAGA-EAST",
    "name": "Kirinyaga East",
    "countyCode": "020"
  },
  {
    "code": "KE-SC-020-KIRINYAGA-NORTH-MWEA-WEST",
    "name": "Kirinyaga North/Mwea West",
    "countyCode": "020"
  },
  {
    "code": "KE-SC-020-KIRINYAGA-SOUTH",
    "name": "Kirinyaga South",
    "countyCode": "020"
  },
  {
    "code": "KE-SC-020-KIRINYAGA-WEST",
    "name": "Kirinyaga West",
    "countyCode": "020"
  },
  {
    "code": "KE-SC-021-GATANGA",
    "name": "Gatanga",
    "countyCode": "021"
  },
  {
    "code": "KE-SC-021-KANDARA",
    "name": "Kandara",
    "countyCode": "021"
  },
  {
    "code": "KE-SC-021-KANGEMA",
    "name": "Kangema",
    "countyCode": "021"
  },
  {
    "code": "KE-SC-021-KIGUMO",
    "name": "Kigumo",
    "countyCode": "021"
  },
  {
    "code": "KE-SC-021-KIHARU",
    "name": "Kiharu",
    "countyCode": "021"
  },
  {
    "code": "KE-SC-021-MATHIOYA",
    "name": "Mathioya",
    "countyCode": "021"
  },
  {
    "code": "KE-SC-021-MURANGA-SOUTH",
    "name": "Muranga South",
    "countyCode": "021"
  },
  {
    "code": "KE-SC-022-GATUNDU-NORTH",
    "name": "Gatundu North",
    "countyCode": "022"
  },
  {
    "code": "KE-SC-022-GATUNDU-SOUTH",
    "name": "Gatundu South",
    "countyCode": "022"
  },
  {
    "code": "KE-SC-022-GITHUNGURI",
    "name": "Githunguri",
    "countyCode": "022"
  },
  {
    "code": "KE-SC-022-JUJA",
    "name": "Juja",
    "countyCode": "022"
  },
  {
    "code": "KE-SC-022-KABETE",
    "name": "Kabete",
    "countyCode": "022"
  },
  {
    "code": "KE-SC-022-KIAMBAA",
    "name": "Kiambaa",
    "countyCode": "022"
  },
  {
    "code": "KE-SC-022-KIAMBU-TOWN",
    "name": "Kiambu Town",
    "countyCode": "022"
  },
  {
    "code": "KE-SC-022-KIKUYU",
    "name": "Kikuyu",
    "countyCode": "022"
  },
  {
    "code": "KE-SC-022-LARI",
    "name": "Lari",
    "countyCode": "022"
  },
  {
    "code": "KE-SC-022-LIMURU",
    "name": "Limuru",
    "countyCode": "022"
  },
  {
    "code": "KE-SC-022-RUIRU",
    "name": "Ruiru",
    "countyCode": "022"
  },
  {
    "code": "KE-SC-022-THIKA-TOWN",
    "name": "Thika Town",
    "countyCode": "022"
  },
  {
    "code": "KE-SC-023-KIBISH",
    "name": "Kibish",
    "countyCode": "023"
  },
  {
    "code": "KE-SC-023-LOIMA",
    "name": "Loima",
    "countyCode": "023"
  },
  {
    "code": "KE-SC-023-TURKANA-CENTRAL",
    "name": "Turkana Central",
    "countyCode": "023"
  },
  {
    "code": "KE-SC-023-TURKANA-EAST",
    "name": "Turkana East",
    "countyCode": "023"
  },
  {
    "code": "KE-SC-023-TURKANA-NORTH",
    "name": "Turkana North",
    "countyCode": "023"
  },
  {
    "code": "KE-SC-023-TURKANA-SOUTH",
    "name": "Turkana South",
    "countyCode": "023"
  },
  {
    "code": "KE-SC-023-TURKANA-WEST",
    "name": "Turkana West",
    "countyCode": "023"
  },
  {
    "code": "KE-SC-024-POKOT-CENTRAL",
    "name": "Pokot Central",
    "countyCode": "024"
  },
  {
    "code": "KE-SC-024-POKOT-NORTH",
    "name": "Pokot North",
    "countyCode": "024"
  },
  {
    "code": "KE-SC-024-POKOT-SOUTH",
    "name": "Pokot South",
    "countyCode": "024"
  },
  {
    "code": "KE-SC-024-WEST-POKOT",
    "name": "West Pokot",
    "countyCode": "024"
  },
  {
    "code": "KE-SC-025-SAMBURU-CENTRAL",
    "name": "Samburu Central",
    "countyCode": "025"
  },
  {
    "code": "KE-SC-025-SAMBURU-EAST",
    "name": "Samburu East",
    "countyCode": "025"
  },
  {
    "code": "KE-SC-025-SAMBURU-NORTH",
    "name": "Samburu North",
    "countyCode": "025"
  },
  {
    "code": "KE-SC-026-CHERANGANY",
    "name": "Cherangany",
    "countyCode": "026"
  },
  {
    "code": "KE-SC-026-ENDEBESS",
    "name": "Endebess",
    "countyCode": "026"
  },
  {
    "code": "KE-SC-026-KIMININI",
    "name": "Kiminini",
    "countyCode": "026"
  },
  {
    "code": "KE-SC-026-KWANZA",
    "name": "Kwanza",
    "countyCode": "026"
  },
  {
    "code": "KE-SC-026-SABOTI",
    "name": "Saboti",
    "countyCode": "026"
  },
  {
    "code": "KE-SC-027-AINABKOI",
    "name": "Ainabkoi",
    "countyCode": "027"
  },
  {
    "code": "KE-SC-027-KAPSERET",
    "name": "Kapseret",
    "countyCode": "027"
  },
  {
    "code": "KE-SC-027-KESSES",
    "name": "Kesses",
    "countyCode": "027"
  },
  {
    "code": "KE-SC-027-MOIBEN",
    "name": "Moiben",
    "countyCode": "027"
  },
  {
    "code": "KE-SC-027-SOY",
    "name": "Soy",
    "countyCode": "027"
  },
  {
    "code": "KE-SC-027-TURBO",
    "name": "Turbo",
    "countyCode": "027"
  },
  {
    "code": "KE-SC-028-KEIYO-NORTH",
    "name": "Keiyo North",
    "countyCode": "028"
  },
  {
    "code": "KE-SC-028-KEIYO-SOUTH",
    "name": "Keiyo South",
    "countyCode": "028"
  },
  {
    "code": "KE-SC-028-MARAKWET-EAST",
    "name": "Marakwet East",
    "countyCode": "028"
  },
  {
    "code": "KE-SC-028-MARAKWET-WEST",
    "name": "Marakwet West",
    "countyCode": "028"
  },
  {
    "code": "KE-SC-029-ALDAI",
    "name": "Aldai",
    "countyCode": "029"
  },
  {
    "code": "KE-SC-029-CHESUMEI",
    "name": "Chesumei",
    "countyCode": "029"
  },
  {
    "code": "KE-SC-029-EMGWEN",
    "name": "Emgwen",
    "countyCode": "029"
  },
  {
    "code": "KE-SC-029-MOSOP",
    "name": "Mosop",
    "countyCode": "029"
  },
  {
    "code": "KE-SC-029-NANDI-EAST",
    "name": "Nandi East",
    "countyCode": "029"
  },
  {
    "code": "KE-SC-029-TINDERET",
    "name": "Tinderet",
    "countyCode": "029"
  },
  {
    "code": "KE-SC-030-BARINGO-CENTRAL",
    "name": "Baringo Central",
    "countyCode": "030"
  },
  {
    "code": "KE-SC-030-BARINGO-NORTH",
    "name": "Baringo North",
    "countyCode": "030"
  },
  {
    "code": "KE-SC-030-KOIBATEK",
    "name": "Koibatek",
    "countyCode": "030"
  },
  {
    "code": "KE-SC-030-MARIGAT",
    "name": "Marigat",
    "countyCode": "030"
  },
  {
    "code": "KE-SC-030-MOGOTIO",
    "name": "Mogotio",
    "countyCode": "030"
  },
  {
    "code": "KE-SC-030-TIATY",
    "name": "Tiaty",
    "countyCode": "030"
  },
  {
    "code": "KE-SC-031-LAIKIPIA-EAST",
    "name": "Laikipia East",
    "countyCode": "031"
  },
  {
    "code": "KE-SC-031-LAIKIPIA-NORTH",
    "name": "Laikipia North",
    "countyCode": "031"
  },
  {
    "code": "KE-SC-031-LAIKIPIA-WEST",
    "name": "Laikipia West",
    "countyCode": "031"
  },
  {
    "code": "KE-SC-032-GILGIL",
    "name": "Gilgil",
    "countyCode": "032"
  },
  {
    "code": "KE-SC-032-KURESOI-NORTH",
    "name": "Kuresoi North",
    "countyCode": "032"
  },
  {
    "code": "KE-SC-032-KURESOI-SOUTH",
    "name": "Kuresoi South",
    "countyCode": "032"
  },
  {
    "code": "KE-SC-032-MOLO",
    "name": "Molo",
    "countyCode": "032"
  },
  {
    "code": "KE-SC-032-NAIVASHA",
    "name": "Naivasha",
    "countyCode": "032"
  },
  {
    "code": "KE-SC-032-NAKURU-EAST",
    "name": "Nakuru East",
    "countyCode": "032"
  },
  {
    "code": "KE-SC-032-NAKURU-NORTH",
    "name": "Nakuru North",
    "countyCode": "032"
  },
  {
    "code": "KE-SC-032-NAKURU-WEST",
    "name": "Nakuru West",
    "countyCode": "032"
  },
  {
    "code": "KE-SC-032-NJORO",
    "name": "Njoro",
    "countyCode": "032"
  },
  {
    "code": "KE-SC-032-RONGAI",
    "name": "Rongai",
    "countyCode": "032"
  },
  {
    "code": "KE-SC-032-SUBUKIA",
    "name": "Subukia",
    "countyCode": "032"
  },
  {
    "code": "KE-SC-033-NAROK-EAST",
    "name": "Narok East",
    "countyCode": "033"
  },
  {
    "code": "KE-SC-033-NAROK-NORTH",
    "name": "Narok North",
    "countyCode": "033"
  },
  {
    "code": "KE-SC-033-NAROK-SOUTH",
    "name": "Narok South",
    "countyCode": "033"
  },
  {
    "code": "KE-SC-033-NAROK-WEST",
    "name": "Narok West",
    "countyCode": "033"
  },
  {
    "code": "KE-SC-033-TRANSMARA-EAST",
    "name": "Transmara East",
    "countyCode": "033"
  },
  {
    "code": "KE-SC-033-TRANSMARA-WEST",
    "name": "Transmara West",
    "countyCode": "033"
  },
  {
    "code": "KE-SC-034-KAJIADO-CENTRAL",
    "name": "Kajiado Central",
    "countyCode": "034"
  },
  {
    "code": "KE-SC-034-KAJIADO-EAST",
    "name": "Kajiado East",
    "countyCode": "034"
  },
  {
    "code": "KE-SC-034-KAJIADO-NORTH",
    "name": "Kajiado North",
    "countyCode": "034"
  },
  {
    "code": "KE-SC-034-KAJIADO-WEST",
    "name": "Kajiado West",
    "countyCode": "034"
  },
  {
    "code": "KE-SC-034-LOITOKITOK",
    "name": "Loitokitok",
    "countyCode": "034"
  },
  {
    "code": "KE-SC-035-AINAMOI",
    "name": "Ainamoi",
    "countyCode": "035"
  },
  {
    "code": "KE-SC-035-BELGUT",
    "name": "Belgut",
    "countyCode": "035"
  },
  {
    "code": "KE-SC-035-BURETI",
    "name": "Bureti",
    "countyCode": "035"
  },
  {
    "code": "KE-SC-035-KIPKELION-EAST",
    "name": "Kipkelion East",
    "countyCode": "035"
  },
  {
    "code": "KE-SC-035-KIPKELION-WEST",
    "name": "Kipkelion West",
    "countyCode": "035"
  },
  {
    "code": "KE-SC-035-SIGOWET-SOIN",
    "name": "Sigowet/Soin",
    "countyCode": "035"
  },
  {
    "code": "KE-SC-036-BOMET-CENTRAL",
    "name": "Bomet Central",
    "countyCode": "036"
  },
  {
    "code": "KE-SC-036-BOMET-EAST",
    "name": "Bomet East",
    "countyCode": "036"
  },
  {
    "code": "KE-SC-036-CHEPALUNGU",
    "name": "Chepalungu",
    "countyCode": "036"
  },
  {
    "code": "KE-SC-036-KONOIN",
    "name": "Konoin",
    "countyCode": "036"
  },
  {
    "code": "KE-SC-036-SOTIK",
    "name": "Sotik",
    "countyCode": "036"
  },
  {
    "code": "KE-SC-037-BUTERE",
    "name": "Butere",
    "countyCode": "037"
  },
  {
    "code": "KE-SC-037-IKOLOMANI",
    "name": "Ikolomani",
    "countyCode": "037"
  },
  {
    "code": "KE-SC-037-KHWISERO",
    "name": "Khwisero",
    "countyCode": "037"
  },
  {
    "code": "KE-SC-037-LIKUYANI",
    "name": "Likuyani",
    "countyCode": "037"
  },
  {
    "code": "KE-SC-037-LUGARI",
    "name": "Lugari",
    "countyCode": "037"
  },
  {
    "code": "KE-SC-037-LURAMBI",
    "name": "Lurambi",
    "countyCode": "037"
  },
  {
    "code": "KE-SC-037-MALAVA",
    "name": "Malava",
    "countyCode": "037"
  },
  {
    "code": "KE-SC-037-MATUNGU",
    "name": "Matungu",
    "countyCode": "037"
  },
  {
    "code": "KE-SC-037-MUMIAS-EAST",
    "name": "Mumias East",
    "countyCode": "037"
  },
  {
    "code": "KE-SC-037-MUMIAS-WEST",
    "name": "Mumias West",
    "countyCode": "037"
  },
  {
    "code": "KE-SC-037-NAVAKHOLO",
    "name": "Navakholo",
    "countyCode": "037"
  },
  {
    "code": "KE-SC-037-SHINYALU",
    "name": "Shinyalu",
    "countyCode": "037"
  },
  {
    "code": "KE-SC-038-EMUHAYA",
    "name": "Emuhaya",
    "countyCode": "038"
  },
  {
    "code": "KE-SC-038-HAMISI",
    "name": "Hamisi",
    "countyCode": "038"
  },
  {
    "code": "KE-SC-038-LUANDA",
    "name": "Luanda",
    "countyCode": "038"
  },
  {
    "code": "KE-SC-038-SABATIA",
    "name": "Sabatia",
    "countyCode": "038"
  },
  {
    "code": "KE-SC-038-VIHIGA",
    "name": "Vihiga",
    "countyCode": "038"
  },
  {
    "code": "KE-SC-039-BUMULA",
    "name": "Bumula",
    "countyCode": "039"
  },
  {
    "code": "KE-SC-039-CHEPTAIS",
    "name": "Cheptais",
    "countyCode": "039"
  },
  {
    "code": "KE-SC-039-KABUCHAI",
    "name": "Kabuchai",
    "countyCode": "039"
  },
  {
    "code": "KE-SC-039-KANDUYI",
    "name": "Kanduyi",
    "countyCode": "039"
  },
  {
    "code": "KE-SC-039-KIMILILI",
    "name": "Kimilili",
    "countyCode": "039"
  },
  {
    "code": "KE-SC-039-MT-ELGON",
    "name": "Mt Elgon",
    "countyCode": "039"
  },
  {
    "code": "KE-SC-039-SIRISIA",
    "name": "Sirisia",
    "countyCode": "039"
  },
  {
    "code": "KE-SC-039-TONGAREN",
    "name": "Tongaren",
    "countyCode": "039"
  },
  {
    "code": "KE-SC-039-WEBUYE-EAST",
    "name": "Webuye East",
    "countyCode": "039"
  },
  {
    "code": "KE-SC-039-WEBUYE-WEST",
    "name": "Webuye West",
    "countyCode": "039"
  },
  {
    "code": "KE-SC-040-BUNYALA",
    "name": "Bunyala",
    "countyCode": "040"
  },
  {
    "code": "KE-SC-040-BUTULA",
    "name": "Butula",
    "countyCode": "040"
  },
  {
    "code": "KE-SC-040-MATAYOS",
    "name": "Matayos",
    "countyCode": "040"
  },
  {
    "code": "KE-SC-040-NAMBALE",
    "name": "Nambale",
    "countyCode": "040"
  },
  {
    "code": "KE-SC-040-SAMIA",
    "name": "Samia",
    "countyCode": "040"
  },
  {
    "code": "KE-SC-040-TESO-NORTH",
    "name": "Teso North",
    "countyCode": "040"
  },
  {
    "code": "KE-SC-040-TESO-SOUTH",
    "name": "Teso South",
    "countyCode": "040"
  },
  {
    "code": "KE-SC-041-ALEGO-USONGA",
    "name": "Alego Usonga",
    "countyCode": "041"
  },
  {
    "code": "KE-SC-041-BONDO",
    "name": "Bondo",
    "countyCode": "041"
  },
  {
    "code": "KE-SC-041-GEM",
    "name": "Gem",
    "countyCode": "041"
  },
  {
    "code": "KE-SC-041-RARIEDA",
    "name": "Rarieda",
    "countyCode": "041"
  },
  {
    "code": "KE-SC-041-UGENYA",
    "name": "Ugenya",
    "countyCode": "041"
  },
  {
    "code": "KE-SC-041-UGUNJA",
    "name": "Ugunja",
    "countyCode": "041"
  },
  {
    "code": "KE-SC-042-KISUMU-CENTRAL",
    "name": "Kisumu Central",
    "countyCode": "042"
  },
  {
    "code": "KE-SC-042-KISUMU-EAST",
    "name": "Kisumu East",
    "countyCode": "042"
  },
  {
    "code": "KE-SC-042-KISUMU-WEST",
    "name": "Kisumu West",
    "countyCode": "042"
  },
  {
    "code": "KE-SC-042-MUHORONI",
    "name": "Muhoroni",
    "countyCode": "042"
  },
  {
    "code": "KE-SC-042-NYAKACH",
    "name": "Nyakach",
    "countyCode": "042"
  },
  {
    "code": "KE-SC-042-NYANDO",
    "name": "Nyando",
    "countyCode": "042"
  },
  {
    "code": "KE-SC-042-SEME",
    "name": "Seme",
    "countyCode": "042"
  },
  {
    "code": "KE-SC-043-HOMA-BAY-TOWN",
    "name": "Homa Bay Town",
    "countyCode": "043"
  },
  {
    "code": "KE-SC-043-KABONDO-KASIPUL",
    "name": "Kabondo Kasipul",
    "countyCode": "043"
  },
  {
    "code": "KE-SC-043-KARACHUONYO",
    "name": "Karachuonyo",
    "countyCode": "043"
  },
  {
    "code": "KE-SC-043-KASIPUL",
    "name": "Kasipul",
    "countyCode": "043"
  },
  {
    "code": "KE-SC-043-MBITA",
    "name": "Mbita",
    "countyCode": "043"
  },
  {
    "code": "KE-SC-043-NDHIWA",
    "name": "Ndhiwa",
    "countyCode": "043"
  },
  {
    "code": "KE-SC-043-RANGWE",
    "name": "Rangwe",
    "countyCode": "043"
  },
  {
    "code": "KE-SC-043-SUBA",
    "name": "Suba",
    "countyCode": "043"
  },
  {
    "code": "KE-SC-044-AWENDO",
    "name": "Awendo",
    "countyCode": "044"
  },
  {
    "code": "KE-SC-044-KURIA-EAST",
    "name": "Kuria East",
    "countyCode": "044"
  },
  {
    "code": "KE-SC-044-KURIA-WEST",
    "name": "Kuria West",
    "countyCode": "044"
  },
  {
    "code": "KE-SC-044-NYATIKE",
    "name": "Nyatike",
    "countyCode": "044"
  },
  {
    "code": "KE-SC-044-RONGO",
    "name": "Rongo",
    "countyCode": "044"
  },
  {
    "code": "KE-SC-044-SUNA-EAST",
    "name": "Suna East",
    "countyCode": "044"
  },
  {
    "code": "KE-SC-044-SUNA-WEST",
    "name": "Suna West",
    "countyCode": "044"
  },
  {
    "code": "KE-SC-044-URIRI",
    "name": "Uriri",
    "countyCode": "044"
  },
  {
    "code": "KE-SC-045-BOBASI",
    "name": "Bobasi",
    "countyCode": "045"
  },
  {
    "code": "KE-SC-045-BOMACHOGE-BORABU",
    "name": "Bomachoge Borabu",
    "countyCode": "045"
  },
  {
    "code": "KE-SC-045-BOMACHOGE-CHACHE",
    "name": "Bomachoge Chache",
    "countyCode": "045"
  },
  {
    "code": "KE-SC-045-BONCHARI",
    "name": "Bonchari",
    "countyCode": "045"
  },
  {
    "code": "KE-SC-045-KITUTU-CHACHE-NORTH",
    "name": "Kitutu Chache North",
    "countyCode": "045"
  },
  {
    "code": "KE-SC-045-KITUTU-CHACHE-SOUTH",
    "name": "Kitutu Chache South",
    "countyCode": "045"
  },
  {
    "code": "KE-SC-045-NYARIBARI-CHACHE",
    "name": "Nyaribari Chache",
    "countyCode": "045"
  },
  {
    "code": "KE-SC-045-NYARIBARI-MASABA",
    "name": "Nyaribari Masaba",
    "countyCode": "045"
  },
  {
    "code": "KE-SC-045-SOUTH-MUGIRANGO",
    "name": "South Mugirango",
    "countyCode": "045"
  },
  {
    "code": "KE-SC-046-BORABU",
    "name": "Borabu",
    "countyCode": "046"
  },
  {
    "code": "KE-SC-046-MANGA",
    "name": "Manga",
    "countyCode": "046"
  },
  {
    "code": "KE-SC-046-MASABA-NORTH",
    "name": "Masaba North",
    "countyCode": "046"
  },
  {
    "code": "KE-SC-046-NYAMIRA",
    "name": "Nyamira",
    "countyCode": "046"
  },
  {
    "code": "KE-SC-046-NYAMIRA-NORTH",
    "name": "Nyamira North",
    "countyCode": "046"
  },
  {
    "code": "KE-SC-047-DAGORETTI-NORTH",
    "name": "Dagoretti North",
    "countyCode": "047"
  },
  {
    "code": "KE-SC-047-DAGORETTI-SOUTH",
    "name": "Dagoretti South",
    "countyCode": "047"
  },
  {
    "code": "KE-SC-047-EMBAKASI-CENTRAL",
    "name": "Embakasi Central",
    "countyCode": "047"
  },
  {
    "code": "KE-SC-047-EMBAKASI-EAST",
    "name": "Embakasi East",
    "countyCode": "047"
  },
  {
    "code": "KE-SC-047-EMBAKASI-NORTH",
    "name": "Embakasi North",
    "countyCode": "047"
  },
  {
    "code": "KE-SC-047-EMBAKASI-SOUTH",
    "name": "Embakasi South",
    "countyCode": "047"
  },
  {
    "code": "KE-SC-047-EMBAKASI-WEST",
    "name": "Embakasi West",
    "countyCode": "047"
  },
  {
    "code": "KE-SC-047-KAMUKUNJI",
    "name": "Kamukunji",
    "countyCode": "047"
  },
  {
    "code": "KE-SC-047-KASARANI",
    "name": "Kasarani",
    "countyCode": "047"
  },
  {
    "code": "KE-SC-047-KIBRA",
    "name": "Kibra",
    "countyCode": "047"
  },
  {
    "code": "KE-SC-047-LANGATA",
    "name": "Langata",
    "countyCode": "047"
  },
  {
    "code": "KE-SC-047-MAKADARA",
    "name": "Makadara",
    "countyCode": "047"
  },
  {
    "code": "KE-SC-047-MATHARE",
    "name": "Mathare",
    "countyCode": "047"
  },
  {
    "code": "KE-SC-047-ROYSAMBU",
    "name": "Roysambu",
    "countyCode": "047"
  },
  {
    "code": "KE-SC-047-RUARAKA",
    "name": "Ruaraka",
    "countyCode": "047"
  },
  {
    "code": "KE-SC-047-STAREHE",
    "name": "Starehe",
    "countyCode": "047"
  },
  {
    "code": "KE-SC-047-WESTLANDS",
    "name": "Westlands",
    "countyCode": "047"
  }
] as const;
