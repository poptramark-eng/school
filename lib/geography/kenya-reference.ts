/**
 * Fixed Kenya school/council geography reference.
 *
 * Regions: Kenya Police Service published regions/counties list.
 * Counties: Constitution of Kenya, First Schedule.
 * School sub-county names and county grouping: KNBS, 2024 Kenya School
 * Census Report, Table 2.3, "Number of Schools by Level and Sub County".
 * Source: https://www.knbs.or.ke/wp-content/uploads/2026/11/2024-Kenya-School-Census-Report.pdf
 * License: CC BY-NC 4.0 (attribution required; non-commercial use only).
 * Commercial reuse requires permission from the rights holder. Do not treat
 * this reference as cleared for commercial distribution without that permission.
 *
 * This school-sector list is distinct from the 290 constituency-equivalent
 * County Government sub-counties and National Government administrative list.
 * It contains 381 named school reporting units as published in the 2024 census.
 *
 * Pinned edition: 8 regions, 47 counties, 381 school sub-counties.
 */
export const KENYA_REFERENCE_VERSION = "KE-KNBS-SCHOOL-CENSUS-2024";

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
    "code": "SC-001-01",
    "name": "Changamwe",
    "countyCode": "001"
  },
  {
    "code": "SC-001-02",
    "name": "Jomvu",
    "countyCode": "001"
  },
  {
    "code": "SC-001-03",
    "name": "Kisauni",
    "countyCode": "001"
  },
  {
    "code": "SC-001-04",
    "name": "Likoni",
    "countyCode": "001"
  },
  {
    "code": "SC-001-05",
    "name": "Mvita",
    "countyCode": "001"
  },
  {
    "code": "SC-001-06",
    "name": "Nyali",
    "countyCode": "001"
  },
  {
    "code": "SC-002-01",
    "name": "Kinango",
    "countyCode": "002"
  },
  {
    "code": "SC-002-02",
    "name": "Lunga Lunga",
    "countyCode": "002"
  },
  {
    "code": "SC-002-03",
    "name": "Matuga",
    "countyCode": "002"
  },
  {
    "code": "SC-002-04",
    "name": "Msambweni",
    "countyCode": "002"
  },
  {
    "code": "SC-002-05",
    "name": "Samburu",
    "countyCode": "002"
  },
  {
    "code": "SC-002-06",
    "name": "Shimba Hills",
    "countyCode": "002"
  },
  {
    "code": "SC-003-01",
    "name": "Chonyi",
    "countyCode": "003"
  },
  {
    "code": "SC-003-02",
    "name": "Ganze",
    "countyCode": "003"
  },
  {
    "code": "SC-003-03",
    "name": "Kaloleni",
    "countyCode": "003"
  },
  {
    "code": "SC-003-04",
    "name": "Kauma",
    "countyCode": "003"
  },
  {
    "code": "SC-003-05",
    "name": "Kilifi North",
    "countyCode": "003"
  },
  {
    "code": "SC-003-06",
    "name": "Kilifi South",
    "countyCode": "003"
  },
  {
    "code": "SC-003-07",
    "name": "Magarini",
    "countyCode": "003"
  },
  {
    "code": "SC-003-08",
    "name": "Malindi",
    "countyCode": "003"
  },
  {
    "code": "SC-003-09",
    "name": "Rabai",
    "countyCode": "003"
  },
  {
    "code": "SC-004-01",
    "name": "Bangale",
    "countyCode": "004"
  },
  {
    "code": "SC-004-02",
    "name": "Galedyertu",
    "countyCode": "004"
  },
  {
    "code": "SC-004-03",
    "name": "Tana Delta",
    "countyCode": "004"
  },
  {
    "code": "SC-004-04",
    "name": "Tana North",
    "countyCode": "004"
  },
  {
    "code": "SC-004-05",
    "name": "Tana River",
    "countyCode": "004"
  },
  {
    "code": "SC-005-01",
    "name": "Lamu Central",
    "countyCode": "005"
  },
  {
    "code": "SC-005-02",
    "name": "Lamu East",
    "countyCode": "005"
  },
  {
    "code": "SC-005-03",
    "name": "Lamu West",
    "countyCode": "005"
  },
  {
    "code": "SC-006-01",
    "name": "Mwatate",
    "countyCode": "006"
  },
  {
    "code": "SC-006-02",
    "name": "Taita",
    "countyCode": "006"
  },
  {
    "code": "SC-006-03",
    "name": "Taveta",
    "countyCode": "006"
  },
  {
    "code": "SC-006-04",
    "name": "Voi",
    "countyCode": "006"
  },
  {
    "code": "SC-007-01",
    "name": "Balambala",
    "countyCode": "007"
  },
  {
    "code": "SC-007-02",
    "name": "Banane",
    "countyCode": "007"
  },
  {
    "code": "SC-007-03",
    "name": "Bothai",
    "countyCode": "007"
  },
  {
    "code": "SC-007-04",
    "name": "Bura East",
    "countyCode": "007"
  },
  {
    "code": "SC-007-05",
    "name": "Dadaab",
    "countyCode": "007"
  },
  {
    "code": "SC-007-06",
    "name": "Fafi",
    "countyCode": "007"
  },
  {
    "code": "SC-007-07",
    "name": "Garissa",
    "countyCode": "007"
  },
  {
    "code": "SC-007-08",
    "name": "Hulugho",
    "countyCode": "007"
  },
  {
    "code": "SC-007-09",
    "name": "Ijara",
    "countyCode": "007"
  },
  {
    "code": "SC-007-10",
    "name": "Lagdera",
    "countyCode": "007"
  },
  {
    "code": "SC-007-11",
    "name": "Sankuri",
    "countyCode": "007"
  },
  {
    "code": "SC-007-12",
    "name": "Shantabaq",
    "countyCode": "007"
  },
  {
    "code": "SC-008-01",
    "name": "Buna",
    "countyCode": "008"
  },
  {
    "code": "SC-008-02",
    "name": "Eldas",
    "countyCode": "008"
  },
  {
    "code": "SC-008-03",
    "name": "Habaswein",
    "countyCode": "008"
  },
  {
    "code": "SC-008-04",
    "name": "Hadado",
    "countyCode": "008"
  },
  {
    "code": "SC-008-05",
    "name": "Korondile",
    "countyCode": "008"
  },
  {
    "code": "SC-008-06",
    "name": "Kutulo",
    "countyCode": "008"
  },
  {
    "code": "SC-008-07",
    "name": "Sabuli",
    "countyCode": "008"
  },
  {
    "code": "SC-008-08",
    "name": "Tarbaj",
    "countyCode": "008"
  },
  {
    "code": "SC-008-09",
    "name": "Wajir East",
    "countyCode": "008"
  },
  {
    "code": "SC-008-10",
    "name": "Wajir North",
    "countyCode": "008"
  },
  {
    "code": "SC-008-11",
    "name": "Wajir South",
    "countyCode": "008"
  },
  {
    "code": "SC-008-12",
    "name": "Wajir West",
    "countyCode": "008"
  },
  {
    "code": "SC-009-01",
    "name": "Arabia",
    "countyCode": "009"
  },
  {
    "code": "SC-009-02",
    "name": "Ashabito",
    "countyCode": "009"
  },
  {
    "code": "SC-009-03",
    "name": "Banissa",
    "countyCode": "009"
  },
  {
    "code": "SC-009-04",
    "name": "Dandu",
    "countyCode": "009"
  },
  {
    "code": "SC-009-05",
    "name": "Kaliwehiri",
    "countyCode": "009"
  },
  {
    "code": "SC-009-06",
    "name": "Khalalio",
    "countyCode": "009"
  },
  {
    "code": "SC-009-07",
    "name": "Kutulo",
    "countyCode": "009"
  },
  {
    "code": "SC-009-08",
    "name": "Lafey",
    "countyCode": "009"
  },
  {
    "code": "SC-009-09",
    "name": "Mandera Central",
    "countyCode": "009"
  },
  {
    "code": "SC-009-10",
    "name": "Mandera East",
    "countyCode": "009"
  },
  {
    "code": "SC-009-11",
    "name": "Mandera North",
    "countyCode": "009"
  },
  {
    "code": "SC-009-12",
    "name": "Mandera West",
    "countyCode": "009"
  },
  {
    "code": "SC-010-01",
    "name": "Dukana",
    "countyCode": "010"
  },
  {
    "code": "SC-010-02",
    "name": "Laisamis",
    "countyCode": "010"
  },
  {
    "code": "SC-010-03",
    "name": "Loiyangalani",
    "countyCode": "010"
  },
  {
    "code": "SC-010-04",
    "name": "Marsabit Central",
    "countyCode": "010"
  },
  {
    "code": "SC-010-05",
    "name": "Marsabit North/ Chalbi",
    "countyCode": "010"
  },
  {
    "code": "SC-010-06",
    "name": "Moyale",
    "countyCode": "010"
  },
  {
    "code": "SC-010-07",
    "name": "North Horr",
    "countyCode": "010"
  },
  {
    "code": "SC-010-08",
    "name": "Sololo",
    "countyCode": "010"
  },
  {
    "code": "SC-011-01",
    "name": "Cherab",
    "countyCode": "011"
  },
  {
    "code": "SC-011-02",
    "name": "Garbatulla",
    "countyCode": "011"
  },
  {
    "code": "SC-011-03",
    "name": "Isiolo",
    "countyCode": "011"
  },
  {
    "code": "SC-011-04",
    "name": "Merti",
    "countyCode": "011"
  },
  {
    "code": "SC-011-05",
    "name": "Oldonyiro",
    "countyCode": "011"
  },
  {
    "code": "SC-011-06",
    "name": "Sericho",
    "countyCode": "011"
  },
  {
    "code": "SC-012-01",
    "name": "Abogeta",
    "countyCode": "012"
  },
  {
    "code": "SC-012-02",
    "name": "Buuri East",
    "countyCode": "012"
  },
  {
    "code": "SC-012-03",
    "name": "Buuri West",
    "countyCode": "012"
  },
  {
    "code": "SC-012-04",
    "name": "Igembe Central",
    "countyCode": "012"
  },
  {
    "code": "SC-012-05",
    "name": "Igembe North",
    "countyCode": "012"
  },
  {
    "code": "SC-012-06",
    "name": "Igembe South",
    "countyCode": "012"
  },
  {
    "code": "SC-012-07",
    "name": "Igoji",
    "countyCode": "012"
  },
  {
    "code": "SC-012-08",
    "name": "Imenti East",
    "countyCode": "012"
  },
  {
    "code": "SC-012-09",
    "name": "Imenti North",
    "countyCode": "012"
  },
  {
    "code": "SC-012-10",
    "name": "Imenti South",
    "countyCode": "012"
  },
  {
    "code": "SC-012-11",
    "name": "Meru Central",
    "countyCode": "012"
  },
  {
    "code": "SC-012-12",
    "name": "Mutuati",
    "countyCode": "012"
  },
  {
    "code": "SC-012-13",
    "name": "Tigania Central",
    "countyCode": "012"
  },
  {
    "code": "SC-012-14",
    "name": "Tigania East",
    "countyCode": "012"
  },
  {
    "code": "SC-012-15",
    "name": "Tigania West",
    "countyCode": "012"
  },
  {
    "code": "SC-013-01",
    "name": "Chiakariga",
    "countyCode": "013"
  },
  {
    "code": "SC-013-02",
    "name": "Igambang'Ombe",
    "countyCode": "013"
  },
  {
    "code": "SC-013-03",
    "name": "Maara",
    "countyCode": "013"
  },
  {
    "code": "SC-013-04",
    "name": "Meru South",
    "countyCode": "013"
  },
  {
    "code": "SC-013-05",
    "name": "Muthambi",
    "countyCode": "013"
  },
  {
    "code": "SC-013-06",
    "name": "Tharaka North",
    "countyCode": "013"
  },
  {
    "code": "SC-013-07",
    "name": "Tharaka South",
    "countyCode": "013"
  },
  {
    "code": "SC-014-01",
    "name": "Embu East",
    "countyCode": "014"
  },
  {
    "code": "SC-014-02",
    "name": "Embu North",
    "countyCode": "014"
  },
  {
    "code": "SC-014-03",
    "name": "Embu West",
    "countyCode": "014"
  },
  {
    "code": "SC-014-04",
    "name": "Mbeere North",
    "countyCode": "014"
  },
  {
    "code": "SC-014-05",
    "name": "Mbeere South",
    "countyCode": "014"
  },
  {
    "code": "SC-015-01",
    "name": "Ikutha",
    "countyCode": "015"
  },
  {
    "code": "SC-015-02",
    "name": "Katulani",
    "countyCode": "015"
  },
  {
    "code": "SC-015-03",
    "name": "Kisasi",
    "countyCode": "015"
  },
  {
    "code": "SC-015-04",
    "name": "Kitui Central",
    "countyCode": "015"
  },
  {
    "code": "SC-015-05",
    "name": "Kitui West",
    "countyCode": "015"
  },
  {
    "code": "SC-015-06",
    "name": "Kyuso",
    "countyCode": "015"
  },
  {
    "code": "SC-015-07",
    "name": "Lower Yatta",
    "countyCode": "015"
  },
  {
    "code": "SC-015-08",
    "name": "Matinyani",
    "countyCode": "015"
  },
  {
    "code": "SC-015-09",
    "name": "Migwani",
    "countyCode": "015"
  },
  {
    "code": "SC-015-10",
    "name": "Mumoni",
    "countyCode": "015"
  },
  {
    "code": "SC-015-11",
    "name": "Mutitu",
    "countyCode": "015"
  },
  {
    "code": "SC-015-12",
    "name": "Mutitu North",
    "countyCode": "015"
  },
  {
    "code": "SC-015-13",
    "name": "Mutomo",
    "countyCode": "015"
  },
  {
    "code": "SC-015-14",
    "name": "Mwingi Central",
    "countyCode": "015"
  },
  {
    "code": "SC-015-15",
    "name": "Nzambani",
    "countyCode": "015"
  },
  {
    "code": "SC-015-16",
    "name": "Thagicu",
    "countyCode": "015"
  },
  {
    "code": "SC-015-17",
    "name": "Tseikuru",
    "countyCode": "015"
  },
  {
    "code": "SC-016-01",
    "name": "Athi River",
    "countyCode": "016"
  },
  {
    "code": "SC-016-02",
    "name": "Kalama",
    "countyCode": "016"
  },
  {
    "code": "SC-016-03",
    "name": "Kangundo",
    "countyCode": "016"
  },
  {
    "code": "SC-016-04",
    "name": "Kathiani",
    "countyCode": "016"
  },
  {
    "code": "SC-016-05",
    "name": "Koma",
    "countyCode": "016"
  },
  {
    "code": "SC-016-06",
    "name": "Machakos",
    "countyCode": "016"
  },
  {
    "code": "SC-016-07",
    "name": "Masinga",
    "countyCode": "016"
  },
  {
    "code": "SC-016-08",
    "name": "Mwala",
    "countyCode": "016"
  },
  {
    "code": "SC-016-09",
    "name": "Yatta",
    "countyCode": "016"
  },
  {
    "code": "SC-017-01",
    "name": "Kathonzweni",
    "countyCode": "017"
  },
  {
    "code": "SC-017-02",
    "name": "Kibwezi",
    "countyCode": "017"
  },
  {
    "code": "SC-017-03",
    "name": "Kilungu",
    "countyCode": "017"
  },
  {
    "code": "SC-017-04",
    "name": "Makindu",
    "countyCode": "017"
  },
  {
    "code": "SC-017-05",
    "name": "Makueni",
    "countyCode": "017"
  },
  {
    "code": "SC-017-06",
    "name": "Mbooni East",
    "countyCode": "017"
  },
  {
    "code": "SC-017-07",
    "name": "Mbooni West",
    "countyCode": "017"
  },
  {
    "code": "SC-017-08",
    "name": "Mukaa",
    "countyCode": "017"
  },
  {
    "code": "SC-017-09",
    "name": "Nzaui",
    "countyCode": "017"
  },
  {
    "code": "SC-018-01",
    "name": "Gathanji",
    "countyCode": "018"
  },
  {
    "code": "SC-018-02",
    "name": "Kinangop",
    "countyCode": "018"
  },
  {
    "code": "SC-018-03",
    "name": "Kipipiri",
    "countyCode": "018"
  },
  {
    "code": "SC-018-04",
    "name": "Mirangine",
    "countyCode": "018"
  },
  {
    "code": "SC-018-05",
    "name": "Nyandarua Central",
    "countyCode": "018"
  },
  {
    "code": "SC-018-06",
    "name": "Nyandarua North",
    "countyCode": "018"
  },
  {
    "code": "SC-018-07",
    "name": "Nyandarua South",
    "countyCode": "018"
  },
  {
    "code": "SC-018-08",
    "name": "Nyandarua West",
    "countyCode": "018"
  },
  {
    "code": "SC-019-01",
    "name": "Kieni East",
    "countyCode": "019"
  },
  {
    "code": "SC-019-02",
    "name": "Kieni West",
    "countyCode": "019"
  },
  {
    "code": "SC-019-03",
    "name": "Mathira East",
    "countyCode": "019"
  },
  {
    "code": "SC-019-04",
    "name": "Mathira West",
    "countyCode": "019"
  },
  {
    "code": "SC-019-05",
    "name": "Mt. Kenya Forest",
    "countyCode": "019"
  },
  {
    "code": "SC-019-06",
    "name": "Mukurweini",
    "countyCode": "019"
  },
  {
    "code": "SC-019-07",
    "name": "Nyeri Central",
    "countyCode": "019"
  },
  {
    "code": "SC-019-08",
    "name": "Nyeri South",
    "countyCode": "019"
  },
  {
    "code": "SC-019-09",
    "name": "Tetu",
    "countyCode": "019"
  },
  {
    "code": "SC-020-01",
    "name": "Kirinyaga Central",
    "countyCode": "020"
  },
  {
    "code": "SC-020-02",
    "name": "Kirinyaga East",
    "countyCode": "020"
  },
  {
    "code": "SC-020-03",
    "name": "Kirinyaga West",
    "countyCode": "020"
  },
  {
    "code": "SC-020-04",
    "name": "Mwea East",
    "countyCode": "020"
  },
  {
    "code": "SC-020-05",
    "name": "Mwea West",
    "countyCode": "020"
  },
  {
    "code": "SC-021-01",
    "name": "Gatanga",
    "countyCode": "021"
  },
  {
    "code": "SC-021-02",
    "name": "Ithanga/Kakuzi",
    "countyCode": "021"
  },
  {
    "code": "SC-021-03",
    "name": "Kahuro",
    "countyCode": "021"
  },
  {
    "code": "SC-021-04",
    "name": "Kandara",
    "countyCode": "021"
  },
  {
    "code": "SC-021-05",
    "name": "Kangema",
    "countyCode": "021"
  },
  {
    "code": "SC-021-06",
    "name": "Kigumo",
    "countyCode": "021"
  },
  {
    "code": "SC-021-07",
    "name": "Mathioya",
    "countyCode": "021"
  },
  {
    "code": "SC-021-08",
    "name": "Murang'a East",
    "countyCode": "021"
  },
  {
    "code": "SC-021-09",
    "name": "Murang'a South",
    "countyCode": "021"
  },
  {
    "code": "SC-022-01",
    "name": "Gatundu North",
    "countyCode": "022"
  },
  {
    "code": "SC-022-02",
    "name": "Gatundu South",
    "countyCode": "022"
  },
  {
    "code": "SC-022-03",
    "name": "Githunguri",
    "countyCode": "022"
  },
  {
    "code": "SC-022-04",
    "name": "Githurai",
    "countyCode": "022"
  },
  {
    "code": "SC-022-05",
    "name": "Juja",
    "countyCode": "022"
  },
  {
    "code": "SC-022-06",
    "name": "Kabete",
    "countyCode": "022"
  },
  {
    "code": "SC-022-07",
    "name": "Kiambaa",
    "countyCode": "022"
  },
  {
    "code": "SC-022-08",
    "name": "Kiambu",
    "countyCode": "022"
  },
  {
    "code": "SC-022-09",
    "name": "Kikuyu",
    "countyCode": "022"
  },
  {
    "code": "SC-022-10",
    "name": "Lari",
    "countyCode": "022"
  },
  {
    "code": "SC-022-11",
    "name": "Limuru",
    "countyCode": "022"
  },
  {
    "code": "SC-022-12",
    "name": "Ndeiya",
    "countyCode": "022"
  },
  {
    "code": "SC-022-13",
    "name": "Ruiru",
    "countyCode": "022"
  },
  {
    "code": "SC-022-14",
    "name": "Thika East",
    "countyCode": "022"
  },
  {
    "code": "SC-022-15",
    "name": "Thika West",
    "countyCode": "022"
  },
  {
    "code": "SC-023-01",
    "name": "Aroo",
    "countyCode": "023"
  },
  {
    "code": "SC-023-02",
    "name": "Kibish",
    "countyCode": "023"
  },
  {
    "code": "SC-023-03",
    "name": "Loima",
    "countyCode": "023"
  },
  {
    "code": "SC-023-04",
    "name": "Lokichoggio",
    "countyCode": "023"
  },
  {
    "code": "SC-023-05",
    "name": "Lokiriama",
    "countyCode": "023"
  },
  {
    "code": "SC-023-06",
    "name": "Turkana Central",
    "countyCode": "023"
  },
  {
    "code": "SC-023-07",
    "name": "Turkana East",
    "countyCode": "023"
  },
  {
    "code": "SC-023-08",
    "name": "Turkana North",
    "countyCode": "023"
  },
  {
    "code": "SC-023-09",
    "name": "Turkana South",
    "countyCode": "023"
  },
  {
    "code": "SC-023-10",
    "name": "Turkana West",
    "countyCode": "023"
  },
  {
    "code": "SC-024-01",
    "name": "Kacheliba",
    "countyCode": "024"
  },
  {
    "code": "SC-024-02",
    "name": "Kipkomo",
    "countyCode": "024"
  },
  {
    "code": "SC-024-03",
    "name": "Pokot Central",
    "countyCode": "024"
  },
  {
    "code": "SC-024-04",
    "name": "Pokot North",
    "countyCode": "024"
  },
  {
    "code": "SC-024-05",
    "name": "Pokot South",
    "countyCode": "024"
  },
  {
    "code": "SC-024-06",
    "name": "West Pokot",
    "countyCode": "024"
  },
  {
    "code": "SC-025-01",
    "name": "Samburu Central",
    "countyCode": "025"
  },
  {
    "code": "SC-025-02",
    "name": "Samburu East",
    "countyCode": "025"
  },
  {
    "code": "SC-025-03",
    "name": "Samburu North",
    "countyCode": "025"
  },
  {
    "code": "SC-026-01",
    "name": "Endebess",
    "countyCode": "026"
  },
  {
    "code": "SC-026-02",
    "name": "Kiminini",
    "countyCode": "026"
  },
  {
    "code": "SC-026-03",
    "name": "Kwanza",
    "countyCode": "026"
  },
  {
    "code": "SC-026-04",
    "name": "Trans Nzoia East",
    "countyCode": "026"
  },
  {
    "code": "SC-026-05",
    "name": "Trans Nzoia West",
    "countyCode": "026"
  },
  {
    "code": "SC-027-01",
    "name": "Ainabkoi",
    "countyCode": "027"
  },
  {
    "code": "SC-027-02",
    "name": "Kapseret",
    "countyCode": "027"
  },
  {
    "code": "SC-027-03",
    "name": "Kesses",
    "countyCode": "027"
  },
  {
    "code": "SC-027-04",
    "name": "Moiben",
    "countyCode": "027"
  },
  {
    "code": "SC-027-05",
    "name": "Soy",
    "countyCode": "027"
  },
  {
    "code": "SC-027-06",
    "name": "Turbo",
    "countyCode": "027"
  },
  {
    "code": "SC-028-01",
    "name": "Keiyo North",
    "countyCode": "028"
  },
  {
    "code": "SC-028-02",
    "name": "Keiyo South",
    "countyCode": "028"
  },
  {
    "code": "SC-028-03",
    "name": "Marakwet East",
    "countyCode": "028"
  },
  {
    "code": "SC-028-04",
    "name": "Marakwet West",
    "countyCode": "028"
  },
  {
    "code": "SC-029-01",
    "name": "Chesumei",
    "countyCode": "029"
  },
  {
    "code": "SC-029-02",
    "name": "Nandi Central",
    "countyCode": "029"
  },
  {
    "code": "SC-029-03",
    "name": "Nandi East",
    "countyCode": "029"
  },
  {
    "code": "SC-029-04",
    "name": "Nandi North",
    "countyCode": "029"
  },
  {
    "code": "SC-029-05",
    "name": "Nandi South",
    "countyCode": "029"
  },
  {
    "code": "SC-029-06",
    "name": "Tinderet",
    "countyCode": "029"
  },
  {
    "code": "SC-030-01",
    "name": "Baringo Central",
    "countyCode": "030"
  },
  {
    "code": "SC-030-02",
    "name": "Baringo North",
    "countyCode": "030"
  },
  {
    "code": "SC-030-03",
    "name": "Koibatek",
    "countyCode": "030"
  },
  {
    "code": "SC-030-04",
    "name": "Marigat",
    "countyCode": "030"
  },
  {
    "code": "SC-030-05",
    "name": "Mogotio",
    "countyCode": "030"
  },
  {
    "code": "SC-030-06",
    "name": "Tiaty East",
    "countyCode": "030"
  },
  {
    "code": "SC-030-07",
    "name": "Tiaty West",
    "countyCode": "030"
  },
  {
    "code": "SC-031-01",
    "name": "Laikipia Central",
    "countyCode": "031"
  },
  {
    "code": "SC-031-02",
    "name": "Laikipia East",
    "countyCode": "031"
  },
  {
    "code": "SC-031-03",
    "name": "Laikipia North",
    "countyCode": "031"
  },
  {
    "code": "SC-031-04",
    "name": "Laikipia West",
    "countyCode": "031"
  },
  {
    "code": "SC-031-05",
    "name": "Nyahururu",
    "countyCode": "031"
  },
  {
    "code": "SC-032-01",
    "name": "Gilgil",
    "countyCode": "032"
  },
  {
    "code": "SC-032-02",
    "name": "Kuresoi North",
    "countyCode": "032"
  },
  {
    "code": "SC-032-03",
    "name": "Kuresoi South",
    "countyCode": "032"
  },
  {
    "code": "SC-032-04",
    "name": "Molo",
    "countyCode": "032"
  },
  {
    "code": "SC-032-05",
    "name": "Naivasha",
    "countyCode": "032"
  },
  {
    "code": "SC-032-06",
    "name": "Nakuru East",
    "countyCode": "032"
  },
  {
    "code": "SC-032-07",
    "name": "Nakuru North",
    "countyCode": "032"
  },
  {
    "code": "SC-032-08",
    "name": "Nakuru West",
    "countyCode": "032"
  },
  {
    "code": "SC-032-09",
    "name": "Njoro",
    "countyCode": "032"
  },
  {
    "code": "SC-032-10",
    "name": "Rongai",
    "countyCode": "032"
  },
  {
    "code": "SC-032-11",
    "name": "Subukia",
    "countyCode": "032"
  },
  {
    "code": "SC-033-01",
    "name": "Narok Central",
    "countyCode": "033"
  },
  {
    "code": "SC-033-02",
    "name": "Narok East",
    "countyCode": "033"
  },
  {
    "code": "SC-033-03",
    "name": "Narok North",
    "countyCode": "033"
  },
  {
    "code": "SC-033-04",
    "name": "Narok South",
    "countyCode": "033"
  },
  {
    "code": "SC-033-05",
    "name": "Narok West",
    "countyCode": "033"
  },
  {
    "code": "SC-033-06",
    "name": "Transmara East",
    "countyCode": "033"
  },
  {
    "code": "SC-033-07",
    "name": "Transmara South",
    "countyCode": "033"
  },
  {
    "code": "SC-033-08",
    "name": "Transmara West",
    "countyCode": "033"
  },
  {
    "code": "SC-034-01",
    "name": "Elangata Wuas",
    "countyCode": "034"
  },
  {
    "code": "SC-034-02",
    "name": "Isinya",
    "countyCode": "034"
  },
  {
    "code": "SC-034-03",
    "name": "Kajiado Central",
    "countyCode": "034"
  },
  {
    "code": "SC-034-04",
    "name": "Kajiado North",
    "countyCode": "034"
  },
  {
    "code": "SC-034-05",
    "name": "Kajiado West",
    "countyCode": "034"
  },
  {
    "code": "SC-034-06",
    "name": "Loitokitok",
    "countyCode": "034"
  },
  {
    "code": "SC-034-07",
    "name": "Mashuuru",
    "countyCode": "034"
  },
  {
    "code": "SC-034-08",
    "name": "Oloilelai",
    "countyCode": "034"
  },
  {
    "code": "SC-035-01",
    "name": "Belgut",
    "countyCode": "035"
  },
  {
    "code": "SC-035-02",
    "name": "Bureti",
    "countyCode": "035"
  },
  {
    "code": "SC-035-03",
    "name": "Kericho East",
    "countyCode": "035"
  },
  {
    "code": "SC-035-04",
    "name": "Kipkelion",
    "countyCode": "035"
  },
  {
    "code": "SC-035-05",
    "name": "Londiani",
    "countyCode": "035"
  },
  {
    "code": "SC-035-06",
    "name": "Soin-Sigowet",
    "countyCode": "035"
  },
  {
    "code": "SC-036-01",
    "name": "Bomet Central",
    "countyCode": "036"
  },
  {
    "code": "SC-036-02",
    "name": "Bomet East",
    "countyCode": "036"
  },
  {
    "code": "SC-036-03",
    "name": "Chepalungu",
    "countyCode": "036"
  },
  {
    "code": "SC-036-04",
    "name": "Konoin",
    "countyCode": "036"
  },
  {
    "code": "SC-036-05",
    "name": "Sotik",
    "countyCode": "036"
  },
  {
    "code": "SC-037-01",
    "name": "Butere",
    "countyCode": "037"
  },
  {
    "code": "SC-037-02",
    "name": "Kakamega Central",
    "countyCode": "037"
  },
  {
    "code": "SC-037-03",
    "name": "Kakamega East",
    "countyCode": "037"
  },
  {
    "code": "SC-037-04",
    "name": "Kakamega North",
    "countyCode": "037"
  },
  {
    "code": "SC-037-05",
    "name": "Kakamega South",
    "countyCode": "037"
  },
  {
    "code": "SC-037-06",
    "name": "Khwisero",
    "countyCode": "037"
  },
  {
    "code": "SC-037-07",
    "name": "Likuyani",
    "countyCode": "037"
  },
  {
    "code": "SC-037-08",
    "name": "Lugari",
    "countyCode": "037"
  },
  {
    "code": "SC-037-09",
    "name": "Matete",
    "countyCode": "037"
  },
  {
    "code": "SC-037-10",
    "name": "Matungu",
    "countyCode": "037"
  },
  {
    "code": "SC-037-11",
    "name": "Mumias East",
    "countyCode": "037"
  },
  {
    "code": "SC-037-12",
    "name": "Mumias West",
    "countyCode": "037"
  },
  {
    "code": "SC-037-13",
    "name": "Navakholo",
    "countyCode": "037"
  },
  {
    "code": "SC-038-01",
    "name": "Emuhaya",
    "countyCode": "038"
  },
  {
    "code": "SC-038-02",
    "name": "Hamisi",
    "countyCode": "038"
  },
  {
    "code": "SC-038-03",
    "name": "Luanda",
    "countyCode": "038"
  },
  {
    "code": "SC-038-04",
    "name": "Sabatia",
    "countyCode": "038"
  },
  {
    "code": "SC-038-05",
    "name": "Vihiga",
    "countyCode": "038"
  },
  {
    "code": "SC-039-01",
    "name": "Bumula",
    "countyCode": "039"
  },
  {
    "code": "SC-039-02",
    "name": "Bungoma Central",
    "countyCode": "039"
  },
  {
    "code": "SC-039-03",
    "name": "Bungoma East",
    "countyCode": "039"
  },
  {
    "code": "SC-039-04",
    "name": "Bungoma North",
    "countyCode": "039"
  },
  {
    "code": "SC-039-05",
    "name": "Bungoma South",
    "countyCode": "039"
  },
  {
    "code": "SC-039-06",
    "name": "Bungoma West",
    "countyCode": "039"
  },
  {
    "code": "SC-039-07",
    "name": "Cheptais",
    "countyCode": "039"
  },
  {
    "code": "SC-039-08",
    "name": "Kimilili",
    "countyCode": "039"
  },
  {
    "code": "SC-039-09",
    "name": "Kopsiro",
    "countyCode": "039"
  },
  {
    "code": "SC-039-10",
    "name": "Mt Elgon",
    "countyCode": "039"
  },
  {
    "code": "SC-039-11",
    "name": "Mt Elgon Forest",
    "countyCode": "039"
  },
  {
    "code": "SC-039-12",
    "name": "Tongaren",
    "countyCode": "039"
  },
  {
    "code": "SC-039-13",
    "name": "Webuye West",
    "countyCode": "039"
  },
  {
    "code": "SC-040-01",
    "name": "Bunyala",
    "countyCode": "040"
  },
  {
    "code": "SC-040-02",
    "name": "Busia",
    "countyCode": "040"
  },
  {
    "code": "SC-040-03",
    "name": "Butula",
    "countyCode": "040"
  },
  {
    "code": "SC-040-04",
    "name": "Nambale",
    "countyCode": "040"
  },
  {
    "code": "SC-040-05",
    "name": "Samia",
    "countyCode": "040"
  },
  {
    "code": "SC-040-06",
    "name": "Teso North",
    "countyCode": "040"
  },
  {
    "code": "SC-040-07",
    "name": "Teso South",
    "countyCode": "040"
  },
  {
    "code": "SC-041-01",
    "name": "Bondo",
    "countyCode": "041"
  },
  {
    "code": "SC-041-02",
    "name": "Gem",
    "countyCode": "041"
  },
  {
    "code": "SC-041-03",
    "name": "Rarieda",
    "countyCode": "041"
  },
  {
    "code": "SC-041-04",
    "name": "Siaya",
    "countyCode": "041"
  },
  {
    "code": "SC-041-05",
    "name": "Ugenya",
    "countyCode": "041"
  },
  {
    "code": "SC-041-06",
    "name": "Ugunja",
    "countyCode": "041"
  },
  {
    "code": "SC-042-01",
    "name": "Kadibo",
    "countyCode": "042"
  },
  {
    "code": "SC-042-02",
    "name": "Kisumu Central",
    "countyCode": "042"
  },
  {
    "code": "SC-042-03",
    "name": "Kisumu East",
    "countyCode": "042"
  },
  {
    "code": "SC-042-04",
    "name": "Kisumu West",
    "countyCode": "042"
  },
  {
    "code": "SC-042-05",
    "name": "Muhoroni",
    "countyCode": "042"
  },
  {
    "code": "SC-042-06",
    "name": "Nyakach",
    "countyCode": "042"
  },
  {
    "code": "SC-042-07",
    "name": "Nyando",
    "countyCode": "042"
  },
  {
    "code": "SC-042-08",
    "name": "Seme",
    "countyCode": "042"
  },
  {
    "code": "SC-043-01",
    "name": "Homa Bay",
    "countyCode": "043"
  },
  {
    "code": "SC-043-02",
    "name": "Mbita",
    "countyCode": "043"
  },
  {
    "code": "SC-043-03",
    "name": "Ndhiwa",
    "countyCode": "043"
  },
  {
    "code": "SC-043-04",
    "name": "Rachuonyo East",
    "countyCode": "043"
  },
  {
    "code": "SC-043-05",
    "name": "Rachuonyo North",
    "countyCode": "043"
  },
  {
    "code": "SC-043-06",
    "name": "Rachuonyo South",
    "countyCode": "043"
  },
  {
    "code": "SC-043-07",
    "name": "Rangwe",
    "countyCode": "043"
  },
  {
    "code": "SC-043-08",
    "name": "Suba Central",
    "countyCode": "043"
  },
  {
    "code": "SC-043-09",
    "name": "Suba South",
    "countyCode": "043"
  },
  {
    "code": "SC-044-01",
    "name": "Awendo",
    "countyCode": "044"
  },
  {
    "code": "SC-044-02",
    "name": "Kuria East",
    "countyCode": "044"
  },
  {
    "code": "SC-044-03",
    "name": "Kuria West",
    "countyCode": "044"
  },
  {
    "code": "SC-044-04",
    "name": "Mabera",
    "countyCode": "044"
  },
  {
    "code": "SC-044-05",
    "name": "Ntimaru",
    "countyCode": "044"
  },
  {
    "code": "SC-044-06",
    "name": "Nyatike North",
    "countyCode": "044"
  },
  {
    "code": "SC-044-07",
    "name": "Nyatike South",
    "countyCode": "044"
  },
  {
    "code": "SC-044-08",
    "name": "Nyatike West",
    "countyCode": "044"
  },
  {
    "code": "SC-044-09",
    "name": "Rongo",
    "countyCode": "044"
  },
  {
    "code": "SC-044-10",
    "name": "Suna East",
    "countyCode": "044"
  },
  {
    "code": "SC-044-11",
    "name": "Suna West",
    "countyCode": "044"
  },
  {
    "code": "SC-044-12",
    "name": "Uriri",
    "countyCode": "044"
  },
  {
    "code": "SC-045-01",
    "name": "Etago",
    "countyCode": "045"
  },
  {
    "code": "SC-045-02",
    "name": "Gucha",
    "countyCode": "045"
  },
  {
    "code": "SC-045-03",
    "name": "Gucha South",
    "countyCode": "045"
  },
  {
    "code": "SC-045-04",
    "name": "Kenyenya",
    "countyCode": "045"
  },
  {
    "code": "SC-045-05",
    "name": "Kisii Central",
    "countyCode": "045"
  },
  {
    "code": "SC-045-06",
    "name": "Kisii South",
    "countyCode": "045"
  },
  {
    "code": "SC-045-07",
    "name": "Kitutu Central",
    "countyCode": "045"
  },
  {
    "code": "SC-045-08",
    "name": "Marani",
    "countyCode": "045"
  },
  {
    "code": "SC-045-09",
    "name": "Masaba South",
    "countyCode": "045"
  },
  {
    "code": "SC-045-10",
    "name": "Nyamache",
    "countyCode": "045"
  },
  {
    "code": "SC-045-11",
    "name": "Sameta",
    "countyCode": "045"
  },
  {
    "code": "SC-046-01",
    "name": "Borabu",
    "countyCode": "046"
  },
  {
    "code": "SC-046-02",
    "name": "Manga",
    "countyCode": "046"
  },
  {
    "code": "SC-046-03",
    "name": "Masaba North",
    "countyCode": "046"
  },
  {
    "code": "SC-046-04",
    "name": "Nyamira North",
    "countyCode": "046"
  },
  {
    "code": "SC-046-05",
    "name": "Nyamira South",
    "countyCode": "046"
  },
  {
    "code": "SC-047-01",
    "name": "Dagoretti",
    "countyCode": "047"
  },
  {
    "code": "SC-047-02",
    "name": "Embakasi",
    "countyCode": "047"
  },
  {
    "code": "SC-047-03",
    "name": "Kamukunji",
    "countyCode": "047"
  },
  {
    "code": "SC-047-04",
    "name": "Kasarani",
    "countyCode": "047"
  },
  {
    "code": "SC-047-05",
    "name": "Kibra",
    "countyCode": "047"
  },
  {
    "code": "SC-047-06",
    "name": "Lang'Ata",
    "countyCode": "047"
  },
  {
    "code": "SC-047-07",
    "name": "Makadara",
    "countyCode": "047"
  },
  {
    "code": "SC-047-08",
    "name": "Mathare",
    "countyCode": "047"
  },
  {
    "code": "SC-047-09",
    "name": "Njiru",
    "countyCode": "047"
  },
  {
    "code": "SC-047-10",
    "name": "Starehe",
    "countyCode": "047"
  },
  {
    "code": "SC-047-11",
    "name": "Westlands",
    "countyCode": "047"
  }
] as const;
