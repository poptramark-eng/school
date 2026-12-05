/**
 * Fixed Kenya national administrative reference data.
 *
 * Source: Kenya National Bureau of Statistics, Statistical Abstract 2026,
 * "Administrative Units" table (published 2026).
 * The report states CC BY-NC 4.0. Confirm reuse rights before commercial
 * redistribution or commercial deployment of this dataset.
 *
 * This pinned reference edition contains 8 regions, 47 counties and 412
 * administrative sub-county entries. It is not user-editable council data.
 */
export const KENYA_REFERENCE_VERSION = "KE-KNBS-SA-2026";

export const KENYA_REGIONS = [
  {
    "code": "CST",
    "name": "Coast"
  },
  {
    "code": "NEA",
    "name": "North Eastern"
  },
  {
    "code": "EST",
    "name": "Eastern"
  },
  {
    "code": "CEN",
    "name": "Central"
  },
  {
    "code": "RFT",
    "name": "Rift Valley"
  },
  {
    "code": "WST",
    "name": "Western"
  },
  {
    "code": "NYZ",
    "name": "Nyanza"
  },
  {
    "code": "NBI",
    "name": "Nairobi"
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
    "name": "Taita-Taveta",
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
    "name": "Trans-Nzoia",
    "regionCode": "RFT"
  },
  {
    "code": "027",
    "name": "Uasin Gishu",
    "regionCode": "RFT"
  },
  {
    "code": "028",
    "name": "Elgeyo-Marakwet",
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
    "code": "001-001",
    "name": "Kisauni",
    "countyCode": "001"
  },
  {
    "code": "001-002",
    "name": "Nyali",
    "countyCode": "001"
  },
  {
    "code": "001-003",
    "name": "Mombasa",
    "countyCode": "001"
  },
  {
    "code": "001-004",
    "name": "Changamwe",
    "countyCode": "001"
  },
  {
    "code": "001-005",
    "name": "Jomvu",
    "countyCode": "001"
  },
  {
    "code": "001-006",
    "name": "Likoni",
    "countyCode": "001"
  },
  {
    "code": "002-001",
    "name": "Matuga",
    "countyCode": "002"
  },
  {
    "code": "002-002",
    "name": "Shimba Hills",
    "countyCode": "002"
  },
  {
    "code": "002-003",
    "name": "Msambweni",
    "countyCode": "002"
  },
  {
    "code": "002-004",
    "name": "Kinango",
    "countyCode": "002"
  },
  {
    "code": "002-005",
    "name": "Samburu",
    "countyCode": "002"
  },
  {
    "code": "002-006",
    "name": "Lungalunga",
    "countyCode": "002"
  },
  {
    "code": "003-001",
    "name": "Kilifi North",
    "countyCode": "003"
  },
  {
    "code": "003-002",
    "name": "Kilifi South",
    "countyCode": "003"
  },
  {
    "code": "003-003",
    "name": "Chonyi",
    "countyCode": "003"
  },
  {
    "code": "003-004",
    "name": "Malindi",
    "countyCode": "003"
  },
  {
    "code": "003-005",
    "name": "Rabai",
    "countyCode": "003"
  },
  {
    "code": "003-006",
    "name": "Ganze",
    "countyCode": "003"
  },
  {
    "code": "003-007",
    "name": "Kauma",
    "countyCode": "003"
  },
  {
    "code": "003-008",
    "name": "Magarini",
    "countyCode": "003"
  },
  {
    "code": "003-009",
    "name": "Kaloleni",
    "countyCode": "003"
  },
  {
    "code": "004-001",
    "name": "Tana River",
    "countyCode": "004"
  },
  {
    "code": "004-002",
    "name": "Galledyertu",
    "countyCode": "004"
  },
  {
    "code": "004-003",
    "name": "Tana North",
    "countyCode": "004"
  },
  {
    "code": "004-004",
    "name": "Bangale",
    "countyCode": "004"
  },
  {
    "code": "004-005",
    "name": "Tana Delta",
    "countyCode": "004"
  },
  {
    "code": "004-006",
    "name": "Tarasaa",
    "countyCode": "004"
  },
  {
    "code": "005-001",
    "name": "Lamu Central",
    "countyCode": "005"
  },
  {
    "code": "005-002",
    "name": "Lamu West",
    "countyCode": "005"
  },
  {
    "code": "005-003",
    "name": "Lamu East",
    "countyCode": "005"
  },
  {
    "code": "006-001",
    "name": "Taveta",
    "countyCode": "006"
  },
  {
    "code": "006-002",
    "name": "Voi",
    "countyCode": "006"
  },
  {
    "code": "006-003",
    "name": "Mwatate",
    "countyCode": "006"
  },
  {
    "code": "006-004",
    "name": "Taita",
    "countyCode": "006"
  },
  {
    "code": "007-001",
    "name": "Garissa",
    "countyCode": "007"
  },
  {
    "code": "007-002",
    "name": "Bura East",
    "countyCode": "007"
  },
  {
    "code": "007-003",
    "name": "Fafi",
    "countyCode": "007"
  },
  {
    "code": "007-004",
    "name": "Balambala",
    "countyCode": "007"
  },
  {
    "code": "007-005",
    "name": "Ijara",
    "countyCode": "007"
  },
  {
    "code": "007-006",
    "name": "Lagdera",
    "countyCode": "007"
  },
  {
    "code": "007-007",
    "name": "Shanta-Abaq",
    "countyCode": "007"
  },
  {
    "code": "007-008",
    "name": "Dadaab",
    "countyCode": "007"
  },
  {
    "code": "007-009",
    "name": "Liboi",
    "countyCode": "007"
  },
  {
    "code": "007-010",
    "name": "Hulugho",
    "countyCode": "007"
  },
  {
    "code": "007-011",
    "name": "Bothai",
    "countyCode": "007"
  },
  {
    "code": "008-001",
    "name": "Tarbaj",
    "countyCode": "008"
  },
  {
    "code": "008-002",
    "name": "Kotulo Wajir",
    "countyCode": "008"
  },
  {
    "code": "008-003",
    "name": "Wajir North",
    "countyCode": "008"
  },
  {
    "code": "008-004",
    "name": "Wajir East",
    "countyCode": "008"
  },
  {
    "code": "008-005",
    "name": "Khorof Harar",
    "countyCode": "008"
  },
  {
    "code": "008-006",
    "name": "Wajir West",
    "countyCode": "008"
  },
  {
    "code": "008-007",
    "name": "Hadado",
    "countyCode": "008"
  },
  {
    "code": "008-008",
    "name": "Buna",
    "countyCode": "008"
  },
  {
    "code": "008-009",
    "name": "Korondille",
    "countyCode": "008"
  },
  {
    "code": "008-010",
    "name": "Wajir South",
    "countyCode": "008"
  },
  {
    "code": "008-011",
    "name": "Diff",
    "countyCode": "008"
  },
  {
    "code": "008-012",
    "name": "Eldas",
    "countyCode": "008"
  },
  {
    "code": "008-013",
    "name": "Eldas South",
    "countyCode": "008"
  },
  {
    "code": "008-014",
    "name": "Habaswein",
    "countyCode": "008"
  },
  {
    "code": "009-001",
    "name": "Mandera East",
    "countyCode": "009"
  },
  {
    "code": "009-002",
    "name": "Khalalio",
    "countyCode": "009"
  },
  {
    "code": "009-003",
    "name": "Arabia",
    "countyCode": "009"
  },
  {
    "code": "009-004",
    "name": "Mandera Central",
    "countyCode": "009"
  },
  {
    "code": "009-005",
    "name": "Kotulo",
    "countyCode": "009"
  },
  {
    "code": "009-006",
    "name": "Mandera West",
    "countyCode": "009"
  },
  {
    "code": "009-007",
    "name": "Dandu",
    "countyCode": "009"
  },
  {
    "code": "009-008",
    "name": "Lafey",
    "countyCode": "009"
  },
  {
    "code": "009-009",
    "name": "Banisa",
    "countyCode": "009"
  },
  {
    "code": "009-010",
    "name": "Kiliwehiri",
    "countyCode": "009"
  },
  {
    "code": "009-011",
    "name": "Mandera North",
    "countyCode": "009"
  },
  {
    "code": "009-012",
    "name": "Ashabito",
    "countyCode": "009"
  },
  {
    "code": "010-001",
    "name": "Marsabit Central",
    "countyCode": "010"
  },
  {
    "code": "010-002",
    "name": "Marsabit South/Laisamis",
    "countyCode": "010"
  },
  {
    "code": "010-003",
    "name": "Marsabit North",
    "countyCode": "010"
  },
  {
    "code": "010-004",
    "name": "Turbi-Bubisa",
    "countyCode": "010"
  },
  {
    "code": "010-005",
    "name": "Sololo",
    "countyCode": "010"
  },
  {
    "code": "010-006",
    "name": "Loiyangalani",
    "countyCode": "010"
  },
  {
    "code": "010-007",
    "name": "North Horr",
    "countyCode": "010"
  },
  {
    "code": "010-008",
    "name": "Dukana",
    "countyCode": "010"
  },
  {
    "code": "010-009",
    "name": "Moyale",
    "countyCode": "010"
  },
  {
    "code": "011-001",
    "name": "Isiolo",
    "countyCode": "011"
  },
  {
    "code": "011-002",
    "name": "Merti",
    "countyCode": "011"
  },
  {
    "code": "011-003",
    "name": "Cherab",
    "countyCode": "011"
  },
  {
    "code": "011-004",
    "name": "Garbatulla",
    "countyCode": "011"
  },
  {
    "code": "012-001",
    "name": "Meru Central",
    "countyCode": "012"
  },
  {
    "code": "012-002",
    "name": "Maua",
    "countyCode": "012"
  },
  {
    "code": "012-003",
    "name": "Akachiu",
    "countyCode": "012"
  },
  {
    "code": "012-004",
    "name": "Imenti South",
    "countyCode": "012"
  },
  {
    "code": "012-005",
    "name": "Abogeta",
    "countyCode": "012"
  },
  {
    "code": "012-006",
    "name": "Igoji",
    "countyCode": "012"
  },
  {
    "code": "012-007",
    "name": "Tigania West",
    "countyCode": "012"
  },
  {
    "code": "012-008",
    "name": "Tigania East",
    "countyCode": "012"
  },
  {
    "code": "012-009",
    "name": "Igembe Central",
    "countyCode": "012"
  },
  {
    "code": "012-010",
    "name": "Kiengu",
    "countyCode": "012"
  },
  {
    "code": "012-011",
    "name": "Tigania Central",
    "countyCode": "012"
  },
  {
    "code": "012-012",
    "name": "Igembe North",
    "countyCode": "012"
  },
  {
    "code": "012-013",
    "name": "Mutuati",
    "countyCode": "012"
  },
  {
    "code": "012-014",
    "name": "Buuri West",
    "countyCode": "012"
  },
  {
    "code": "012-015",
    "name": "Buuri East",
    "countyCode": "012"
  },
  {
    "code": "012-016",
    "name": "Imenti North",
    "countyCode": "012"
  },
  {
    "code": "013-001",
    "name": "Chuka North",
    "countyCode": "013"
  },
  {
    "code": "013-002",
    "name": "Chuka South",
    "countyCode": "013"
  },
  {
    "code": "013-003",
    "name": "Igamba Ng'ombe",
    "countyCode": "013"
  },
  {
    "code": "013-004",
    "name": "Maara",
    "countyCode": "013"
  },
  {
    "code": "013-005",
    "name": "Muthambi",
    "countyCode": "013"
  },
  {
    "code": "013-006",
    "name": "Tharaka South",
    "countyCode": "013"
  },
  {
    "code": "013-007",
    "name": "Chiakariga",
    "countyCode": "013"
  },
  {
    "code": "013-008",
    "name": "Tharaka North",
    "countyCode": "013"
  },
  {
    "code": "013-009",
    "name": "Mukothima",
    "countyCode": "013"
  },
  {
    "code": "014-001",
    "name": "Embu East",
    "countyCode": "014"
  },
  {
    "code": "014-002",
    "name": "Embu North",
    "countyCode": "014"
  },
  {
    "code": "014-003",
    "name": "Embu West",
    "countyCode": "014"
  },
  {
    "code": "014-004",
    "name": "Mbeere North",
    "countyCode": "014"
  },
  {
    "code": "014-005",
    "name": "Mbeere South",
    "countyCode": "014"
  },
  {
    "code": "014-006",
    "name": "Mwea",
    "countyCode": "014"
  },
  {
    "code": "015-001",
    "name": "Kitui West",
    "countyCode": "015"
  },
  {
    "code": "015-002",
    "name": "Mwingi East",
    "countyCode": "015"
  },
  {
    "code": "015-003",
    "name": "Migwani/Mwingi West",
    "countyCode": "015"
  },
  {
    "code": "015-004",
    "name": "Lower Yatta",
    "countyCode": "015"
  },
  {
    "code": "015-005",
    "name": "Kyuso",
    "countyCode": "015"
  },
  {
    "code": "015-006",
    "name": "Kitui Central",
    "countyCode": "015"
  },
  {
    "code": "015-007",
    "name": "Ikutha",
    "countyCode": "015"
  },
  {
    "code": "015-008",
    "name": "Matinyani",
    "countyCode": "015"
  },
  {
    "code": "015-009",
    "name": "Tseikuru",
    "countyCode": "015"
  },
  {
    "code": "015-010",
    "name": "Kisasi",
    "countyCode": "015"
  },
  {
    "code": "015-011",
    "name": "Mwingi Central",
    "countyCode": "015"
  },
  {
    "code": "015-012",
    "name": "Katulani",
    "countyCode": "015"
  },
  {
    "code": "015-013",
    "name": "Mutitu",
    "countyCode": "015"
  },
  {
    "code": "015-014",
    "name": "Mutitu North",
    "countyCode": "015"
  },
  {
    "code": "015-015",
    "name": "Mutomo",
    "countyCode": "015"
  },
  {
    "code": "015-016",
    "name": "Mumoni",
    "countyCode": "015"
  },
  {
    "code": "015-017",
    "name": "Thagichu",
    "countyCode": "015"
  },
  {
    "code": "015-018",
    "name": "Nzambani",
    "countyCode": "015"
  },
  {
    "code": "016-001",
    "name": "Matungulu",
    "countyCode": "016"
  },
  {
    "code": "016-002",
    "name": "Masinga",
    "countyCode": "016"
  },
  {
    "code": "016-003",
    "name": "Mwala",
    "countyCode": "016"
  },
  {
    "code": "016-004",
    "name": "Kathiani",
    "countyCode": "016"
  },
  {
    "code": "016-005",
    "name": "Athi River",
    "countyCode": "016"
  },
  {
    "code": "016-006",
    "name": "Machakos",
    "countyCode": "016"
  },
  {
    "code": "016-007",
    "name": "Kalama",
    "countyCode": "016"
  },
  {
    "code": "016-008",
    "name": "Kangundo",
    "countyCode": "016"
  },
  {
    "code": "016-009",
    "name": "Yatta",
    "countyCode": "016"
  },
  {
    "code": "017-001",
    "name": "Kibwezi",
    "countyCode": "017"
  },
  {
    "code": "017-002",
    "name": "Kambu",
    "countyCode": "017"
  },
  {
    "code": "017-003",
    "name": "Kilungu",
    "countyCode": "017"
  },
  {
    "code": "017-004",
    "name": "Mukaa",
    "countyCode": "017"
  },
  {
    "code": "017-005",
    "name": "Makindu",
    "countyCode": "017"
  },
  {
    "code": "017-006",
    "name": "Kathonzweni",
    "countyCode": "017"
  },
  {
    "code": "017-007",
    "name": "Makueni",
    "countyCode": "017"
  },
  {
    "code": "017-008",
    "name": "Mbooni West",
    "countyCode": "017"
  },
  {
    "code": "017-009",
    "name": "Nzaui",
    "countyCode": "017"
  },
  {
    "code": "017-010",
    "name": "Mbooni East",
    "countyCode": "017"
  },
  {
    "code": "018-001",
    "name": "Nyandarua Central",
    "countyCode": "018"
  },
  {
    "code": "018-002",
    "name": "Nyandarua North",
    "countyCode": "018"
  },
  {
    "code": "018-003",
    "name": "Aberdares",
    "countyCode": "018"
  },
  {
    "code": "018-004",
    "name": "Nyandarua West",
    "countyCode": "018"
  },
  {
    "code": "018-005",
    "name": "Gathanji",
    "countyCode": "018"
  },
  {
    "code": "018-006",
    "name": "Mirangine",
    "countyCode": "018"
  },
  {
    "code": "018-007",
    "name": "Wanjohi",
    "countyCode": "018"
  },
  {
    "code": "018-008",
    "name": "Kipipiri",
    "countyCode": "018"
  },
  {
    "code": "018-009",
    "name": "North Kinangop",
    "countyCode": "018"
  },
  {
    "code": "018-010",
    "name": "South Kinangop",
    "countyCode": "018"
  },
  {
    "code": "019-001",
    "name": "Mathira West",
    "countyCode": "019"
  },
  {
    "code": "019-002",
    "name": "Nyeri South",
    "countyCode": "019"
  },
  {
    "code": "019-003",
    "name": "Kieni East",
    "countyCode": "019"
  },
  {
    "code": "019-004",
    "name": "Nyeri Central",
    "countyCode": "019"
  },
  {
    "code": "019-005",
    "name": "Mathira East",
    "countyCode": "019"
  },
  {
    "code": "019-006",
    "name": "Tetu",
    "countyCode": "019"
  },
  {
    "code": "019-007",
    "name": "Mukurweini",
    "countyCode": "019"
  },
  {
    "code": "019-008",
    "name": "Kieni West",
    "countyCode": "019"
  },
  {
    "code": "020-001",
    "name": "Kirinyaga East",
    "countyCode": "020"
  },
  {
    "code": "020-002",
    "name": "Kirinyaga Central",
    "countyCode": "020"
  },
  {
    "code": "020-003",
    "name": "Kirinyaga West",
    "countyCode": "020"
  },
  {
    "code": "020-004",
    "name": "Mwea West",
    "countyCode": "020"
  },
  {
    "code": "020-005",
    "name": "Mwea East",
    "countyCode": "020"
  },
  {
    "code": "021-001",
    "name": "Murang'a East",
    "countyCode": "021"
  },
  {
    "code": "021-002",
    "name": "Kigumo",
    "countyCode": "021"
  },
  {
    "code": "021-003",
    "name": "Murang'a South",
    "countyCode": "021"
  },
  {
    "code": "021-004",
    "name": "Gatanga",
    "countyCode": "021"
  },
  {
    "code": "021-005",
    "name": "Ithanga/Kakuzi",
    "countyCode": "021"
  },
  {
    "code": "021-006",
    "name": "Kahuro",
    "countyCode": "021"
  },
  {
    "code": "021-007",
    "name": "Mathioya",
    "countyCode": "021"
  },
  {
    "code": "021-008",
    "name": "Kandara",
    "countyCode": "021"
  },
  {
    "code": "021-009",
    "name": "Kangema",
    "countyCode": "021"
  },
  {
    "code": "022-001",
    "name": "Thika West",
    "countyCode": "022"
  },
  {
    "code": "022-002",
    "name": "Juja",
    "countyCode": "022"
  },
  {
    "code": "022-003",
    "name": "Kabete",
    "countyCode": "022"
  },
  {
    "code": "022-004",
    "name": "Kikuyu",
    "countyCode": "022"
  },
  {
    "code": "022-005",
    "name": "Kiambu",
    "countyCode": "022"
  },
  {
    "code": "022-006",
    "name": "Kiambaa",
    "countyCode": "022"
  },
  {
    "code": "022-007",
    "name": "Limuru",
    "countyCode": "022"
  },
  {
    "code": "022-008",
    "name": "Ndeiya",
    "countyCode": "022"
  },
  {
    "code": "022-009",
    "name": "Thika East",
    "countyCode": "022"
  },
  {
    "code": "022-010",
    "name": "Ruiru",
    "countyCode": "022"
  },
  {
    "code": "022-011",
    "name": "Githurai",
    "countyCode": "022"
  },
  {
    "code": "022-012",
    "name": "Gatundu North",
    "countyCode": "022"
  },
  {
    "code": "022-013",
    "name": "Gatundu South",
    "countyCode": "022"
  },
  {
    "code": "022-014",
    "name": "Githunguri",
    "countyCode": "022"
  },
  {
    "code": "022-015",
    "name": "Lari",
    "countyCode": "022"
  },
  {
    "code": "023-001",
    "name": "Turkana Central",
    "countyCode": "023"
  },
  {
    "code": "023-002",
    "name": "Turkana East",
    "countyCode": "023"
  },
  {
    "code": "023-003",
    "name": "Suguta",
    "countyCode": "023"
  },
  {
    "code": "023-004",
    "name": "Turkana West",
    "countyCode": "023"
  },
  {
    "code": "023-005",
    "name": "Lokichoggio",
    "countyCode": "023"
  },
  {
    "code": "023-006",
    "name": "Turkana North",
    "countyCode": "023"
  },
  {
    "code": "023-007",
    "name": "Kibish",
    "countyCode": "023"
  },
  {
    "code": "023-008",
    "name": "Loima",
    "countyCode": "023"
  },
  {
    "code": "023-009",
    "name": "Lokiriama",
    "countyCode": "023"
  },
  {
    "code": "023-010",
    "name": "Turkana South",
    "countyCode": "023"
  },
  {
    "code": "023-011",
    "name": "Aroo",
    "countyCode": "023"
  },
  {
    "code": "024-001",
    "name": "West Pokot",
    "countyCode": "024"
  },
  {
    "code": "024-002",
    "name": "Kipkomo",
    "countyCode": "024"
  },
  {
    "code": "024-003",
    "name": "Pokot South",
    "countyCode": "024"
  },
  {
    "code": "024-004",
    "name": "Pokot Central",
    "countyCode": "024"
  },
  {
    "code": "024-005",
    "name": "Pokot North",
    "countyCode": "024"
  },
  {
    "code": "024-006",
    "name": "Kacheliba",
    "countyCode": "024"
  },
  {
    "code": "025-001",
    "name": "Samburu Central",
    "countyCode": "025"
  },
  {
    "code": "025-002",
    "name": "Samburu North",
    "countyCode": "025"
  },
  {
    "code": "025-003",
    "name": "Samburu East",
    "countyCode": "025"
  },
  {
    "code": "026-001",
    "name": "Saboti",
    "countyCode": "026"
  },
  {
    "code": "026-002",
    "name": "Trans Nzoia West",
    "countyCode": "026"
  },
  {
    "code": "026-003",
    "name": "Kiminini",
    "countyCode": "026"
  },
  {
    "code": "026-004",
    "name": "Endebess",
    "countyCode": "026"
  },
  {
    "code": "026-005",
    "name": "Kwanza",
    "countyCode": "026"
  },
  {
    "code": "026-006",
    "name": "Trans Nzoia East",
    "countyCode": "026"
  },
  {
    "code": "027-001",
    "name": "Turbo",
    "countyCode": "027"
  },
  {
    "code": "027-002",
    "name": "Soy",
    "countyCode": "027"
  },
  {
    "code": "027-003",
    "name": "Ainabkoi",
    "countyCode": "027"
  },
  {
    "code": "027-004",
    "name": "Moiben",
    "countyCode": "027"
  },
  {
    "code": "027-005",
    "name": "Kesses",
    "countyCode": "027"
  },
  {
    "code": "027-006",
    "name": "Kapsaret",
    "countyCode": "027"
  },
  {
    "code": "028-001",
    "name": "Keiyo North",
    "countyCode": "028"
  },
  {
    "code": "028-002",
    "name": "Marakwet West",
    "countyCode": "028"
  },
  {
    "code": "028-003",
    "name": "Keiyo South",
    "countyCode": "028"
  },
  {
    "code": "028-004",
    "name": "Marakwet East",
    "countyCode": "028"
  },
  {
    "code": "029-001",
    "name": "Nandi North",
    "countyCode": "029"
  },
  {
    "code": "029-002",
    "name": "Nandi South",
    "countyCode": "029"
  },
  {
    "code": "029-003",
    "name": "Nandi East",
    "countyCode": "029"
  },
  {
    "code": "029-004",
    "name": "Nandi Central",
    "countyCode": "029"
  },
  {
    "code": "029-005",
    "name": "Tinderet",
    "countyCode": "029"
  },
  {
    "code": "029-006",
    "name": "Chesumei",
    "countyCode": "029"
  },
  {
    "code": "030-001",
    "name": "Kolowa",
    "countyCode": "030"
  },
  {
    "code": "030-002",
    "name": "Tiaty West",
    "countyCode": "030"
  },
  {
    "code": "030-003",
    "name": "Tiaty East",
    "countyCode": "030"
  },
  {
    "code": "030-004",
    "name": "Mogotio",
    "countyCode": "030"
  },
  {
    "code": "030-005",
    "name": "Koibatek",
    "countyCode": "030"
  },
  {
    "code": "030-006",
    "name": "Baringo Central",
    "countyCode": "030"
  },
  {
    "code": "030-007",
    "name": "Marigat",
    "countyCode": "030"
  },
  {
    "code": "030-008",
    "name": "Mukutani",
    "countyCode": "030"
  },
  {
    "code": "030-009",
    "name": "Baringo North",
    "countyCode": "030"
  },
  {
    "code": "030-010",
    "name": "Baringo West",
    "countyCode": "030"
  },
  {
    "code": "031-001",
    "name": "Laikipia East",
    "countyCode": "031"
  },
  {
    "code": "031-002",
    "name": "Laikipia Central",
    "countyCode": "031"
  },
  {
    "code": "031-003",
    "name": "Nyahururu",
    "countyCode": "031"
  },
  {
    "code": "031-004",
    "name": "Laikipia West",
    "countyCode": "031"
  },
  {
    "code": "031-005",
    "name": "Kirima",
    "countyCode": "031"
  },
  {
    "code": "031-006",
    "name": "Laikipia North",
    "countyCode": "031"
  },
  {
    "code": "032-001",
    "name": "Kuresoi South",
    "countyCode": "032"
  },
  {
    "code": "032-002",
    "name": "Kuresoi North",
    "countyCode": "032"
  },
  {
    "code": "032-003",
    "name": "Nakuru North",
    "countyCode": "032"
  },
  {
    "code": "032-004",
    "name": "Gilgil",
    "countyCode": "032"
  },
  {
    "code": "032-005",
    "name": "Rongai",
    "countyCode": "032"
  },
  {
    "code": "032-006",
    "name": "Subukia",
    "countyCode": "032"
  },
  {
    "code": "032-007",
    "name": "Naivasha",
    "countyCode": "032"
  },
  {
    "code": "032-008",
    "name": "Molo",
    "countyCode": "032"
  },
  {
    "code": "032-009",
    "name": "Nakuru East",
    "countyCode": "032"
  },
  {
    "code": "032-010",
    "name": "Nakuru West",
    "countyCode": "032"
  },
  {
    "code": "032-011",
    "name": "Njoro",
    "countyCode": "032"
  },
  {
    "code": "033-001",
    "name": "Narok South",
    "countyCode": "033"
  },
  {
    "code": "033-002",
    "name": "Narok Amalo",
    "countyCode": "033"
  },
  {
    "code": "033-003",
    "name": "Narok North",
    "countyCode": "033"
  },
  {
    "code": "033-004",
    "name": "Narok Central",
    "countyCode": "033"
  },
  {
    "code": "033-005",
    "name": "Transmara West",
    "countyCode": "033"
  },
  {
    "code": "033-006",
    "name": "Transmara South",
    "countyCode": "033"
  },
  {
    "code": "033-007",
    "name": "Transmara East",
    "countyCode": "033"
  },
  {
    "code": "033-008",
    "name": "Narok East",
    "countyCode": "033"
  },
  {
    "code": "033-009",
    "name": "Narok West",
    "countyCode": "033"
  },
  {
    "code": "034-001",
    "name": "Kajiado Central",
    "countyCode": "034"
  },
  {
    "code": "034-002",
    "name": "Oloililai",
    "countyCode": "034"
  },
  {
    "code": "034-003",
    "name": "Isinya",
    "countyCode": "034"
  },
  {
    "code": "034-004",
    "name": "Mashuru",
    "countyCode": "034"
  },
  {
    "code": "034-005",
    "name": "Kajiado North",
    "countyCode": "034"
  },
  {
    "code": "034-006",
    "name": "Kajiado West",
    "countyCode": "034"
  },
  {
    "code": "034-007",
    "name": "Elangata- Wuas",
    "countyCode": "034"
  },
  {
    "code": "034-008",
    "name": "Loitoktok",
    "countyCode": "034"
  },
  {
    "code": "035-001",
    "name": "Kericho East",
    "countyCode": "035"
  },
  {
    "code": "035-002",
    "name": "Belgut",
    "countyCode": "035"
  },
  {
    "code": "035-003",
    "name": "Sigowet",
    "countyCode": "035"
  },
  {
    "code": "035-004",
    "name": "Soin",
    "countyCode": "035"
  },
  {
    "code": "035-005",
    "name": "Kipkelion",
    "countyCode": "035"
  },
  {
    "code": "035-006",
    "name": "Londiani",
    "countyCode": "035"
  },
  {
    "code": "035-007",
    "name": "Bureti",
    "countyCode": "035"
  },
  {
    "code": "036-001",
    "name": "Bomet Central",
    "countyCode": "036"
  },
  {
    "code": "036-002",
    "name": "Bomet East",
    "countyCode": "036"
  },
  {
    "code": "036-003",
    "name": "Chepalungu",
    "countyCode": "036"
  },
  {
    "code": "036-004",
    "name": "Sotik",
    "countyCode": "036"
  },
  {
    "code": "036-005",
    "name": "Konoin",
    "countyCode": "036"
  },
  {
    "code": "037-001",
    "name": "Kakamega Central",
    "countyCode": "037"
  },
  {
    "code": "037-002",
    "name": "Kakamega South",
    "countyCode": "037"
  },
  {
    "code": "037-003",
    "name": "Kakamega East",
    "countyCode": "037"
  },
  {
    "code": "037-004",
    "name": "Kabras West",
    "countyCode": "037"
  },
  {
    "code": "037-005",
    "name": "Kabras East",
    "countyCode": "037"
  },
  {
    "code": "037-006",
    "name": "Lugari",
    "countyCode": "037"
  },
  {
    "code": "037-007",
    "name": "Likuyani",
    "countyCode": "037"
  },
  {
    "code": "037-008",
    "name": "Navakholo",
    "countyCode": "037"
  },
  {
    "code": "037-009",
    "name": "Matete",
    "countyCode": "037"
  },
  {
    "code": "037-010",
    "name": "Khwisero",
    "countyCode": "037"
  },
  {
    "code": "037-011",
    "name": "Mumias East",
    "countyCode": "037"
  },
  {
    "code": "037-012",
    "name": "Matungu",
    "countyCode": "037"
  },
  {
    "code": "037-013",
    "name": "Mumias West",
    "countyCode": "037"
  },
  {
    "code": "037-014",
    "name": "Butere",
    "countyCode": "037"
  },
  {
    "code": "038-001",
    "name": "Hamisi",
    "countyCode": "038"
  },
  {
    "code": "038-002",
    "name": "Tiriki East",
    "countyCode": "038"
  },
  {
    "code": "038-003",
    "name": "Luanda",
    "countyCode": "038"
  },
  {
    "code": "038-004",
    "name": "Emuhaya",
    "countyCode": "038"
  },
  {
    "code": "038-005",
    "name": "Sabatia",
    "countyCode": "038"
  },
  {
    "code": "038-006",
    "name": "Vihiga",
    "countyCode": "038"
  },
  {
    "code": "039-001",
    "name": "Bungoma North",
    "countyCode": "039"
  },
  {
    "code": "039-002",
    "name": "Tongaren",
    "countyCode": "039"
  },
  {
    "code": "039-003",
    "name": "Kimilili",
    "countyCode": "039"
  },
  {
    "code": "039-004",
    "name": "Bungoma South",
    "countyCode": "039"
  },
  {
    "code": "039-005",
    "name": "Bumula",
    "countyCode": "039"
  },
  {
    "code": "039-006",
    "name": "Kimaeti",
    "countyCode": "039"
  },
  {
    "code": "039-007",
    "name": "Bungoma West",
    "countyCode": "039"
  },
  {
    "code": "039-008",
    "name": "Webuye West",
    "countyCode": "039"
  },
  {
    "code": "039-009",
    "name": "Webuye East",
    "countyCode": "039"
  },
  {
    "code": "039-010",
    "name": "Bungoma Central",
    "countyCode": "039"
  },
  {
    "code": "039-011",
    "name": "Mt. Elgon",
    "countyCode": "039"
  },
  {
    "code": "039-012",
    "name": "Kopsiro",
    "countyCode": "039"
  },
  {
    "code": "039-013",
    "name": "Cheptais",
    "countyCode": "039"
  },
  {
    "code": "040-001",
    "name": "Busia",
    "countyCode": "040"
  },
  {
    "code": "040-002",
    "name": "Butula",
    "countyCode": "040"
  },
  {
    "code": "040-003",
    "name": "Samia",
    "countyCode": "040"
  },
  {
    "code": "040-004",
    "name": "Bunyala",
    "countyCode": "040"
  },
  {
    "code": "040-005",
    "name": "Nambale",
    "countyCode": "040"
  },
  {
    "code": "040-006",
    "name": "Teso North",
    "countyCode": "040"
  },
  {
    "code": "040-007",
    "name": "Changara",
    "countyCode": "040"
  },
  {
    "code": "040-008",
    "name": "Teso South",
    "countyCode": "040"
  },
  {
    "code": "040-009",
    "name": "Teso Central",
    "countyCode": "040"
  },
  {
    "code": "041-001",
    "name": "Siaya",
    "countyCode": "041"
  },
  {
    "code": "041-002",
    "name": "Ugenya",
    "countyCode": "041"
  },
  {
    "code": "041-003",
    "name": "Gem Yala",
    "countyCode": "041"
  },
  {
    "code": "041-004",
    "name": "Gem Wagai",
    "countyCode": "041"
  },
  {
    "code": "041-005",
    "name": "Ugunja",
    "countyCode": "041"
  },
  {
    "code": "041-006",
    "name": "Bondo",
    "countyCode": "041"
  },
  {
    "code": "041-007",
    "name": "Usigu",
    "countyCode": "041"
  },
  {
    "code": "041-008",
    "name": "Rarieda",
    "countyCode": "041"
  },
  {
    "code": "042-001",
    "name": "Kisumu Central",
    "countyCode": "042"
  },
  {
    "code": "042-002",
    "name": "Kisumu East",
    "countyCode": "042"
  },
  {
    "code": "042-003",
    "name": "Kisumu West",
    "countyCode": "042"
  },
  {
    "code": "042-004",
    "name": "Seme",
    "countyCode": "042"
  },
  {
    "code": "042-005",
    "name": "Nyando",
    "countyCode": "042"
  },
  {
    "code": "042-006",
    "name": "Kadibo",
    "countyCode": "042"
  },
  {
    "code": "042-007",
    "name": "Muhoroni",
    "countyCode": "042"
  },
  {
    "code": "042-008",
    "name": "Nyakach",
    "countyCode": "042"
  },
  {
    "code": "043-001",
    "name": "Homa Bay",
    "countyCode": "043"
  },
  {
    "code": "043-002",
    "name": "Ndhiwa",
    "countyCode": "043"
  },
  {
    "code": "043-003",
    "name": "Suba Central",
    "countyCode": "043"
  },
  {
    "code": "043-004",
    "name": "Suba South",
    "countyCode": "043"
  },
  {
    "code": "043-005",
    "name": "Mbita",
    "countyCode": "043"
  },
  {
    "code": "043-006",
    "name": "Suba West",
    "countyCode": "043"
  },
  {
    "code": "043-007",
    "name": "Rachuonyo South",
    "countyCode": "043"
  },
  {
    "code": "043-008",
    "name": "Rachuonyo North",
    "countyCode": "043"
  },
  {
    "code": "043-009",
    "name": "Rachuonyo West",
    "countyCode": "043"
  },
  {
    "code": "043-010",
    "name": "Rachuonyo East",
    "countyCode": "043"
  },
  {
    "code": "043-011",
    "name": "Rangwe",
    "countyCode": "043"
  },
  {
    "code": "044-001",
    "name": "Suna East",
    "countyCode": "044"
  },
  {
    "code": "044-002",
    "name": "Suna West",
    "countyCode": "044"
  },
  {
    "code": "044-003",
    "name": "Nyatike North",
    "countyCode": "044"
  },
  {
    "code": "044-004",
    "name": "Nyatike South",
    "countyCode": "044"
  },
  {
    "code": "044-005",
    "name": "Nyatike West",
    "countyCode": "044"
  },
  {
    "code": "044-006",
    "name": "Rongo",
    "countyCode": "044"
  },
  {
    "code": "044-007",
    "name": "Awendo",
    "countyCode": "044"
  },
  {
    "code": "044-008",
    "name": "Uriri",
    "countyCode": "044"
  },
  {
    "code": "044-009",
    "name": "Kuria West",
    "countyCode": "044"
  },
  {
    "code": "044-010",
    "name": "Mabera",
    "countyCode": "044"
  },
  {
    "code": "044-011",
    "name": "Kuria East",
    "countyCode": "044"
  },
  {
    "code": "044-012",
    "name": "Ntimaru",
    "countyCode": "044"
  },
  {
    "code": "045-001",
    "name": "Kisii Central",
    "countyCode": "045"
  },
  {
    "code": "045-002",
    "name": "Kisii South",
    "countyCode": "045"
  },
  {
    "code": "045-003",
    "name": "Marani",
    "countyCode": "045"
  },
  {
    "code": "045-004",
    "name": "Masaba South",
    "countyCode": "045"
  },
  {
    "code": "045-005",
    "name": "Gucha",
    "countyCode": "045"
  },
  {
    "code": "045-006",
    "name": "Gucha South",
    "countyCode": "045"
  },
  {
    "code": "045-007",
    "name": "Etago",
    "countyCode": "045"
  },
  {
    "code": "045-008",
    "name": "Sameta",
    "countyCode": "045"
  },
  {
    "code": "045-009",
    "name": "Nyamache",
    "countyCode": "045"
  },
  {
    "code": "045-010",
    "name": "Kenyenya",
    "countyCode": "045"
  },
  {
    "code": "045-011",
    "name": "Kitutu Central",
    "countyCode": "045"
  },
  {
    "code": "046-001",
    "name": "Nyamira South",
    "countyCode": "046"
  },
  {
    "code": "046-002",
    "name": "Nyamira North",
    "countyCode": "046"
  },
  {
    "code": "046-003",
    "name": "Borabu",
    "countyCode": "046"
  },
  {
    "code": "046-004",
    "name": "Manga",
    "countyCode": "046"
  },
  {
    "code": "046-005",
    "name": "Masaba North",
    "countyCode": "046"
  },
  {
    "code": "047-001",
    "name": "Kasarani",
    "countyCode": "047"
  },
  {
    "code": "047-002",
    "name": "Roysambu",
    "countyCode": "047"
  },
  {
    "code": "047-003",
    "name": "Embakasi North",
    "countyCode": "047"
  },
  {
    "code": "047-004",
    "name": "Ruaraka",
    "countyCode": "047"
  },
  {
    "code": "047-005",
    "name": "Kamukunji",
    "countyCode": "047"
  },
  {
    "code": "047-006",
    "name": "Starehe",
    "countyCode": "047"
  },
  {
    "code": "047-007",
    "name": "Embakasi South",
    "countyCode": "047"
  },
  {
    "code": "047-008",
    "name": "Embakasi West",
    "countyCode": "047"
  },
  {
    "code": "047-009",
    "name": "Embakasi East",
    "countyCode": "047"
  },
  {
    "code": "047-010",
    "name": "Embakasi Central",
    "countyCode": "047"
  },
  {
    "code": "047-011",
    "name": "Makadara",
    "countyCode": "047"
  },
  {
    "code": "047-012",
    "name": "Langata",
    "countyCode": "047"
  },
  {
    "code": "047-013",
    "name": "Westlands",
    "countyCode": "047"
  },
  {
    "code": "047-014",
    "name": "Dagoretti North",
    "countyCode": "047"
  },
  {
    "code": "047-015",
    "name": "Dagoretti South",
    "countyCode": "047"
  },
  {
    "code": "047-016",
    "name": "Njiru",
    "countyCode": "047"
  },
  {
    "code": "047-017",
    "name": "Mathare",
    "countyCode": "047"
  },
  {
    "code": "047-018",
    "name": "Kibra",
    "countyCode": "047"
  }
] as const;
