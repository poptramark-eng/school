/**
 * Fixed Kenya County Government administrative reference data.
 *
 * Legal basis: County Governments Act, 2012, section 48(1)(b): county
 * government sub-counties are equivalent to constituencies, subject to the
 * urban-area provision in section 48(2). This is distinct from National
 * Government administrative sub-counties and is the County Government level
 * used by the platform for school/council geography.
 *
 * Sub-county names/parent mapping: Kenya Administrative Divisions dataset,
 * open-admin-data/kenya-administrative-divisions, data/all-subcounty.json,
 * snapshot last updated 2026-09-08, CC BY 4.0. Attribution is required.
 * Region-to-county mapping: Kenya Police Service published regions/counties.
 * County list: Constitution of Kenya, First Schedule.
 *
 * Pinned edition: 8 regions, 47 counties, 290 County Government sub-counties.
 */
export const KENYA_REFERENCE_VERSION = "KE-CGA-290-2026";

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
    "code": "KE027144",
    "name": "Ainabkoi",
    "countyCode": "027"
  },
  {
    "code": "KE035190",
    "name": "Ainamoi",
    "countyCode": "035"
  },
  {
    "code": "KE029152",
    "name": "Aldai",
    "countyCode": "029"
  },
  {
    "code": "KE041234",
    "name": "Alego Usonga",
    "countyCode": "041"
  },
  {
    "code": "KE044254",
    "name": "Awendo",
    "countyCode": "044"
  },
  {
    "code": "KE032174",
    "name": "Bahati",
    "countyCode": "032"
  },
  {
    "code": "KE007028",
    "name": "Balambala",
    "countyCode": "007"
  },
  {
    "code": "KE009040",
    "name": "Banissa",
    "countyCode": "009"
  },
  {
    "code": "KE030159",
    "name": "Baringo Central",
    "countyCode": "030"
  },
  {
    "code": "KE030158",
    "name": "Baringo North",
    "countyCode": "030"
  },
  {
    "code": "KE030160",
    "name": "Baringo South",
    "countyCode": "030"
  },
  {
    "code": "KE035192",
    "name": "Belgut",
    "countyCode": "035"
  },
  {
    "code": "KE045264",
    "name": "Bobasi",
    "countyCode": "045"
  },
  {
    "code": "KE045263",
    "name": "Bomachoge Borabu",
    "countyCode": "045"
  },
  {
    "code": "KE045265",
    "name": "Bomachoge Chache",
    "countyCode": "045"
  },
  {
    "code": "KE036197",
    "name": "Bomet Central",
    "countyCode": "036"
  },
  {
    "code": "KE036196",
    "name": "Bomet East",
    "countyCode": "036"
  },
  {
    "code": "KE045261",
    "name": "Bonchari",
    "countyCode": "045"
  },
  {
    "code": "KE041236",
    "name": "Bondo",
    "countyCode": "041"
  },
  {
    "code": "KE046273",
    "name": "Borabu",
    "countyCode": "046"
  },
  {
    "code": "KE040231",
    "name": "Budalangi",
    "countyCode": "040"
  },
  {
    "code": "KE039219",
    "name": "Bumula",
    "countyCode": "039"
  },
  {
    "code": "KE004020",
    "name": "Bura",
    "countyCode": "004"
  },
  {
    "code": "KE035191",
    "name": "Buret",
    "countyCode": "035"
  },
  {
    "code": "KE037207",
    "name": "Butere",
    "countyCode": "037"
  },
  {
    "code": "KE040229",
    "name": "Butula",
    "countyCode": "040"
  },
  {
    "code": "KE012057",
    "name": "Buuri",
    "countyCode": "012"
  },
  {
    "code": "KE012058",
    "name": "Cental Imenti",
    "countyCode": "012"
  },
  {
    "code": "KE001001",
    "name": "Changamwe",
    "countyCode": "001"
  },
  {
    "code": "KE036195",
    "name": "Chepalungu",
    "countyCode": "036"
  },
  {
    "code": "KE026140",
    "name": "Cherangany",
    "countyCode": "026"
  },
  {
    "code": "KE029154",
    "name": "Chesumei",
    "countyCode": "029"
  },
  {
    "code": "KE007030",
    "name": "Dadaab",
    "countyCode": "007"
  },
  {
    "code": "KE047276",
    "name": "Dagoretti",
    "countyCode": "047"
  },
  {
    "code": "KE007027",
    "name": "Dujis",
    "countyCode": "007"
  },
  {
    "code": "KE030162",
    "name": "Eldama Ravine",
    "countyCode": "030"
  },
  {
    "code": "KE008037",
    "name": "Eldas",
    "countyCode": "008"
  },
  {
    "code": "KE047284",
    "name": "Embakasi Central",
    "countyCode": "047"
  },
  {
    "code": "KE047285",
    "name": "Embakasi East",
    "countyCode": "047"
  },
  {
    "code": "KE047283",
    "name": "Embakasi North",
    "countyCode": "047"
  },
  {
    "code": "KE047282",
    "name": "Embakasi South",
    "countyCode": "047"
  },
  {
    "code": "KE047286",
    "name": "Embakasi West",
    "countyCode": "047"
  },
  {
    "code": "KE029155",
    "name": "Emgwen",
    "countyCode": "029"
  },
  {
    "code": "KE038215",
    "name": "Emuhaya",
    "countyCode": "038"
  },
  {
    "code": "KE033178",
    "name": "Emurua Dikirr",
    "countyCode": "033"
  },
  {
    "code": "KE026137",
    "name": "Endebess",
    "countyCode": "026"
  },
  {
    "code": "KE007031",
    "name": "Fafi",
    "countyCode": "007"
  },
  {
    "code": "KE040230",
    "name": "Funyula",
    "countyCode": "040"
  },
  {
    "code": "KE014065",
    "name": "Gachoka",
    "countyCode": "014"
  },
  {
    "code": "KE004019",
    "name": "Galole",
    "countyCode": "004"
  },
  {
    "code": "KE003015",
    "name": "Ganze",
    "countyCode": "003"
  },
  {
    "code": "KE004018",
    "name": "Garsen",
    "countyCode": "004"
  },
  {
    "code": "KE021110",
    "name": "Gatanga",
    "countyCode": "021"
  },
  {
    "code": "KE022112",
    "name": "Gatundu North",
    "countyCode": "022"
  },
  {
    "code": "KE022111",
    "name": "Gatundu South",
    "countyCode": "022"
  },
  {
    "code": "KE041235",
    "name": "Gem",
    "countyCode": "041"
  },
  {
    "code": "KE020101",
    "name": "Gichugu",
    "countyCode": "020"
  },
  {
    "code": "KE032169",
    "name": "Gilgil",
    "countyCode": "032"
  },
  {
    "code": "KE022116",
    "name": "Githunguri",
    "countyCode": "022"
  },
  {
    "code": "KE038213",
    "name": "Hamisi",
    "countyCode": "038"
  },
  {
    "code": "KE043249",
    "name": "Homa Bay",
    "countyCode": "043"
  },
  {
    "code": "KE012052",
    "name": "Igembe Central",
    "countyCode": "012"
  },
  {
    "code": "KE012053",
    "name": "Igembe North",
    "countyCode": "012"
  },
  {
    "code": "KE012051",
    "name": "Igembe South",
    "countyCode": "012"
  },
  {
    "code": "KE007032",
    "name": "Ijara",
    "countyCode": "007"
  },
  {
    "code": "KE037210",
    "name": "Ikolomani",
    "countyCode": "037"
  },
  {
    "code": "KE011049",
    "name": "Isiolo North",
    "countyCode": "011"
  },
  {
    "code": "KE011050",
    "name": "Isiolo South",
    "countyCode": "011"
  },
  {
    "code": "KE001002",
    "name": "Jomvu",
    "countyCode": "001"
  },
  {
    "code": "KE022113",
    "name": "Juja",
    "countyCode": "022"
  },
  {
    "code": "KE022119",
    "name": "Kabete",
    "countyCode": "022"
  },
  {
    "code": "KE043246",
    "name": "Kabondo Kasipul",
    "countyCode": "043"
  },
  {
    "code": "KE039218",
    "name": "Kabuchai",
    "countyCode": "039"
  },
  {
    "code": "KE024131",
    "name": "Kacheliba",
    "countyCode": "024"
  },
  {
    "code": "KE017085",
    "name": "Kaiti",
    "countyCode": "017"
  },
  {
    "code": "KE034184",
    "name": "Kajiado Central",
    "countyCode": "034"
  },
  {
    "code": "KE034186",
    "name": "Kajiado East",
    "countyCode": "034"
  },
  {
    "code": "KE034183",
    "name": "Kajiado North",
    "countyCode": "034"
  },
  {
    "code": "KE034187",
    "name": "Kajiado South",
    "countyCode": "034"
  },
  {
    "code": "KE034185",
    "name": "Kajiado West",
    "countyCode": "034"
  },
  {
    "code": "KE003013",
    "name": "Kaloleni",
    "countyCode": "003"
  },
  {
    "code": "KE047288",
    "name": "Kamukunji",
    "countyCode": "047"
  },
  {
    "code": "KE021109",
    "name": "Kandara",
    "countyCode": "021"
  },
  {
    "code": "KE039220",
    "name": "Kanduyi",
    "countyCode": "039"
  },
  {
    "code": "KE021104",
    "name": "Kangema",
    "countyCode": "021"
  },
  {
    "code": "KE016077",
    "name": "Kangundo",
    "countyCode": "016"
  },
  {
    "code": "KE024129",
    "name": "Kapenguria",
    "countyCode": "024"
  },
  {
    "code": "KE027145",
    "name": "Kapseret",
    "countyCode": "027"
  },
  {
    "code": "KE043247",
    "name": "Karachuonyo",
    "countyCode": "043"
  },
  {
    "code": "KE047280",
    "name": "Kasarani",
    "countyCode": "047"
  },
  {
    "code": "KE043245",
    "name": "Kasipul",
    "countyCode": "043"
  },
  {
    "code": "KE016079",
    "name": "Kathiani",
    "countyCode": "016"
  },
  {
    "code": "KE028149",
    "name": "Keiyo North",
    "countyCode": "028"
  },
  {
    "code": "KE028150",
    "name": "Keiyo South",
    "countyCode": "028"
  },
  {
    "code": "KE027146",
    "name": "Kesses",
    "countyCode": "027"
  },
  {
    "code": "KE037208",
    "name": "Khwisero",
    "countyCode": "037"
  },
  {
    "code": "KE022118",
    "name": "Kiambaa",
    "countyCode": "022"
  },
  {
    "code": "KE022117",
    "name": "Kiambu",
    "countyCode": "022"
  },
  {
    "code": "KE047278",
    "name": "Kibra",
    "countyCode": "047"
  },
  {
    "code": "KE017088",
    "name": "Kibwezi East",
    "countyCode": "017"
  },
  {
    "code": "KE017087",
    "name": "Kibwezi West",
    "countyCode": "017"
  },
  {
    "code": "KE019095",
    "name": "Kieni",
    "countyCode": "019"
  },
  {
    "code": "KE021107",
    "name": "Kigumo",
    "countyCode": "021"
  },
  {
    "code": "KE021106",
    "name": "Kiharu",
    "countyCode": "021"
  },
  {
    "code": "KE022120",
    "name": "Kikuyu",
    "countyCode": "022"
  },
  {
    "code": "KE033177",
    "name": "Kilgoris",
    "countyCode": "033"
  },
  {
    "code": "KE003011",
    "name": "Kilifi North",
    "countyCode": "003"
  },
  {
    "code": "KE003012",
    "name": "Kilifi South",
    "countyCode": "003"
  },
  {
    "code": "KE047275",
    "name": "Kilimani",
    "countyCode": "047"
  },
  {
    "code": "KE017084",
    "name": "Kilome",
    "countyCode": "017"
  },
  {
    "code": "KE039223",
    "name": "Kimilili",
    "countyCode": "039"
  },
  {
    "code": "KE026139",
    "name": "Kiminini",
    "countyCode": "026"
  },
  {
    "code": "KE002010",
    "name": "Kinango",
    "countyCode": "002"
  },
  {
    "code": "KE018089",
    "name": "Kinangop",
    "countyCode": "018"
  },
  {
    "code": "KE018090",
    "name": "Kipipiri",
    "countyCode": "018"
  },
  {
    "code": "KE035188",
    "name": "Kipkelion East",
    "countyCode": "035"
  },
  {
    "code": "KE035189",
    "name": "Kipkelion West",
    "countyCode": "035"
  },
  {
    "code": "KE020103",
    "name": "Kirinyaga Central",
    "countyCode": "020"
  },
  {
    "code": "KE001003",
    "name": "Kisauni",
    "countyCode": "001"
  },
  {
    "code": "KE042240",
    "name": "Kisumu Central",
    "countyCode": "042"
  },
  {
    "code": "KE042238",
    "name": "Kisumu East",
    "countyCode": "042"
  },
  {
    "code": "KE042239",
    "name": "Kisumu West",
    "countyCode": "042"
  },
  {
    "code": "KE015072",
    "name": "Kitui Central",
    "countyCode": "015"
  },
  {
    "code": "KE015073",
    "name": "Kitui East",
    "countyCode": "015"
  },
  {
    "code": "KE015071",
    "name": "Kitui Rural",
    "countyCode": "015"
  },
  {
    "code": "KE015074",
    "name": "Kitui South",
    "countyCode": "015"
  },
  {
    "code": "KE015070",
    "name": "Kitui West",
    "countyCode": "015"
  },
  {
    "code": "KE045268",
    "name": "Kitutu Chache North",
    "countyCode": "045"
  },
  {
    "code": "KE045269",
    "name": "Kitutu Chache South",
    "countyCode": "045"
  },
  {
    "code": "KE046270",
    "name": "Kitutu Masaba",
    "countyCode": "046"
  },
  {
    "code": "KE036198",
    "name": "Konoin",
    "countyCode": "036"
  },
  {
    "code": "KE032171",
    "name": "Kuresoi North",
    "countyCode": "032"
  },
  {
    "code": "KE032170",
    "name": "Kuresoi South",
    "countyCode": "032"
  },
  {
    "code": "KE044260",
    "name": "Kuria East",
    "countyCode": "044"
  },
  {
    "code": "KE044259",
    "name": "Kuria West",
    "countyCode": "044"
  },
  {
    "code": "KE026136",
    "name": "Kwanza",
    "countyCode": "026"
  },
  {
    "code": "KE009044",
    "name": "Lafey",
    "countyCode": "009"
  },
  {
    "code": "KE007029",
    "name": "Lagdera",
    "countyCode": "007"
  },
  {
    "code": "KE031164",
    "name": "Laikipia East",
    "countyCode": "031"
  },
  {
    "code": "KE031165",
    "name": "Laikipia North",
    "countyCode": "031"
  },
  {
    "code": "KE031163",
    "name": "Laikipia West",
    "countyCode": "031"
  },
  {
    "code": "KE010048",
    "name": "Laisamis",
    "countyCode": "010"
  },
  {
    "code": "KE005021",
    "name": "Lamu East",
    "countyCode": "005"
  },
  {
    "code": "KE005022",
    "name": "Lamu West",
    "countyCode": "005"
  },
  {
    "code": "KE047277",
    "name": "Langata",
    "countyCode": "047"
  },
  {
    "code": "KE022122",
    "name": "Lari",
    "countyCode": "022"
  },
  {
    "code": "KE001005",
    "name": "Likoni",
    "countyCode": "001"
  },
  {
    "code": "KE037200",
    "name": "Likuyani",
    "countyCode": "037"
  },
  {
    "code": "KE022121",
    "name": "Limuru",
    "countyCode": "022"
  },
  {
    "code": "KE023126",
    "name": "Loima",
    "countyCode": "023"
  },
  {
    "code": "KE038214",
    "name": "Luanda",
    "countyCode": "038"
  },
  {
    "code": "KE037199",
    "name": "Lugari",
    "countyCode": "037"
  },
  {
    "code": "KE002008",
    "name": "Lunga Lunga",
    "countyCode": "002"
  },
  {
    "code": "KE037202",
    "name": "Lurambi",
    "countyCode": "037"
  },
  {
    "code": "KE013061",
    "name": "Maara",
    "countyCode": "013"
  },
  {
    "code": "KE016081",
    "name": "Machakos Town",
    "countyCode": "016"
  },
  {
    "code": "KE003017",
    "name": "Magarini",
    "countyCode": "003"
  },
  {
    "code": "KE047287",
    "name": "Makadara",
    "countyCode": "047"
  },
  {
    "code": "KE017086",
    "name": "Makueni",
    "countyCode": "017"
  },
  {
    "code": "KE037201",
    "name": "Malava",
    "countyCode": "037"
  },
  {
    "code": "KE003016",
    "name": "Malindi",
    "countyCode": "003"
  },
  {
    "code": "KE009043",
    "name": "Mandera East",
    "countyCode": "009"
  },
  {
    "code": "KE009041",
    "name": "Mandera North",
    "countyCode": "009"
  },
  {
    "code": "KE009042",
    "name": "Mandera South",
    "countyCode": "009"
  },
  {
    "code": "KE009039",
    "name": "Mandera West",
    "countyCode": "009"
  },
  {
    "code": "KE014063",
    "name": "Manyatta",
    "countyCode": "014"
  },
  {
    "code": "KE021108",
    "name": "Maragwa",
    "countyCode": "021"
  },
  {
    "code": "KE028147",
    "name": "Marakwet East",
    "countyCode": "028"
  },
  {
    "code": "KE028148",
    "name": "Marakwet West",
    "countyCode": "028"
  },
  {
    "code": "KE016075",
    "name": "Masinga",
    "countyCode": "016"
  },
  {
    "code": "KE040228",
    "name": "Matayos",
    "countyCode": "040"
  },
  {
    "code": "KE047290",
    "name": "Mathare",
    "countyCode": "047"
  },
  {
    "code": "KE021105",
    "name": "Mathioya",
    "countyCode": "021"
  },
  {
    "code": "KE019096",
    "name": "Mathira",
    "countyCode": "019"
  },
  {
    "code": "KE002009",
    "name": "Matuga",
    "countyCode": "002"
  },
  {
    "code": "KE037206",
    "name": "Matungu",
    "countyCode": "037"
  },
  {
    "code": "KE016078",
    "name": "Matungulu",
    "countyCode": "016"
  },
  {
    "code": "KE016080",
    "name": "Mavoko",
    "countyCode": "016"
  },
  {
    "code": "KE017083",
    "name": "Mbooni",
    "countyCode": "017"
  },
  {
    "code": "KE030161",
    "name": "Mogotio",
    "countyCode": "030"
  },
  {
    "code": "KE027143",
    "name": "Moiben",
    "countyCode": "027"
  },
  {
    "code": "KE032166",
    "name": "Molo",
    "countyCode": "032"
  },
  {
    "code": "KE029156",
    "name": "Mosop",
    "countyCode": "029"
  },
  {
    "code": "KE010045",
    "name": "Moyale",
    "countyCode": "010"
  },
  {
    "code": "KE002007",
    "name": "Msambweni",
    "countyCode": "002"
  },
  {
    "code": "KE039216",
    "name": "Mt. Elgon",
    "countyCode": "039"
  },
  {
    "code": "KE042243",
    "name": "Muhoroni",
    "countyCode": "042"
  },
  {
    "code": "KE019098",
    "name": "Mukurweni",
    "countyCode": "019"
  },
  {
    "code": "KE037205",
    "name": "Mumias East",
    "countyCode": "037"
  },
  {
    "code": "KE037204",
    "name": "Mumias West",
    "countyCode": "037"
  },
  {
    "code": "KE001006",
    "name": "Mvita",
    "countyCode": "001"
  },
  {
    "code": "KE016082",
    "name": "Mwala",
    "countyCode": "016"
  },
  {
    "code": "KE006025",
    "name": "Mwatate",
    "countyCode": "006"
  },
  {
    "code": "KE020100",
    "name": "Mwea",
    "countyCode": "020"
  },
  {
    "code": "KE015069",
    "name": "Mwingi East",
    "countyCode": "015"
  },
  {
    "code": "KE015067",
    "name": "Mwingi North",
    "countyCode": "015"
  },
  {
    "code": "KE015068",
    "name": "Mwingi West",
    "countyCode": "015"
  },
  {
    "code": "KE032168",
    "name": "Naivasha",
    "countyCode": "032"
  },
  {
    "code": "KE032176",
    "name": "Nakuru Town East",
    "countyCode": "032"
  },
  {
    "code": "KE032175",
    "name": "Nakuru Town West",
    "countyCode": "032"
  },
  {
    "code": "KE040227",
    "name": "Nambale",
    "countyCode": "040"
  },
  {
    "code": "KE029153",
    "name": "Nandi Hills",
    "countyCode": "029"
  },
  {
    "code": "KE033180",
    "name": "Narok East",
    "countyCode": "033"
  },
  {
    "code": "KE033179",
    "name": "Narok North",
    "countyCode": "033"
  },
  {
    "code": "KE033181",
    "name": "Narok South",
    "countyCode": "033"
  },
  {
    "code": "KE033182",
    "name": "Narok West",
    "countyCode": "033"
  },
  {
    "code": "KE037203",
    "name": "Navakholo",
    "countyCode": "037"
  },
  {
    "code": "KE018093",
    "name": "Ndaragwa",
    "countyCode": "018"
  },
  {
    "code": "KE043250",
    "name": "Ndhiwa",
    "countyCode": "043"
  },
  {
    "code": "KE020102",
    "name": "Ndia",
    "countyCode": "020"
  },
  {
    "code": "KE013060",
    "name": "Nithi",
    "countyCode": "013"
  },
  {
    "code": "KE032167",
    "name": "Njoro",
    "countyCode": "032"
  },
  {
    "code": "KE010046",
    "name": "North Horr",
    "countyCode": "010"
  },
  {
    "code": "KE012056",
    "name": "North Imenti",
    "countyCode": "012"
  },
  {
    "code": "KE046272",
    "name": "North Mugirango",
    "countyCode": "046"
  },
  {
    "code": "KE042244",
    "name": "Nyakach",
    "countyCode": "042"
  },
  {
    "code": "KE001004",
    "name": "Nyali",
    "countyCode": "001"
  },
  {
    "code": "KE042242",
    "name": "Nyando",
    "countyCode": "042"
  },
  {
    "code": "KE045267",
    "name": "Nyaribari Chache",
    "countyCode": "045"
  },
  {
    "code": "KE045266",
    "name": "Nyaribari Masaba",
    "countyCode": "045"
  },
  {
    "code": "KE044258",
    "name": "Nyatike",
    "countyCode": "044"
  },
  {
    "code": "KE019099",
    "name": "Nyeri Town",
    "countyCode": "019"
  },
  {
    "code": "KE018092",
    "name": "Ol Jorok",
    "countyCode": "018"
  },
  {
    "code": "KE018091",
    "name": "Ol Kalou",
    "countyCode": "018"
  },
  {
    "code": "KE019097",
    "name": "Othaya",
    "countyCode": "019"
  },
  {
    "code": "KE024132",
    "name": "Pokot South",
    "countyCode": "024"
  },
  {
    "code": "KE003014",
    "name": "Rabai",
    "countyCode": "003"
  },
  {
    "code": "KE043248",
    "name": "Rangwe",
    "countyCode": "043"
  },
  {
    "code": "KE041237",
    "name": "Rarieda",
    "countyCode": "041"
  },
  {
    "code": "KE032173",
    "name": "Rongai",
    "countyCode": "032"
  },
  {
    "code": "KE044253",
    "name": "Rongo",
    "countyCode": "044"
  },
  {
    "code": "KE047279",
    "name": "Roysambu",
    "countyCode": "047"
  },
  {
    "code": "KE047281",
    "name": "Ruaraka",
    "countyCode": "047"
  },
  {
    "code": "KE022115",
    "name": "Ruiru",
    "countyCode": "022"
  },
  {
    "code": "KE014064",
    "name": "Runyenjes",
    "countyCode": "014"
  },
  {
    "code": "KE038212",
    "name": "Sabatia",
    "countyCode": "038"
  },
  {
    "code": "KE026138",
    "name": "Saboti",
    "countyCode": "026"
  },
  {
    "code": "KE010047",
    "name": "Saku",
    "countyCode": "010"
  },
  {
    "code": "KE025135",
    "name": "Samburu East",
    "countyCode": "025"
  },
  {
    "code": "KE025134",
    "name": "Samburu North",
    "countyCode": "025"
  },
  {
    "code": "KE025133",
    "name": "Samburu West",
    "countyCode": "025"
  },
  {
    "code": "KE042241",
    "name": "Seme",
    "countyCode": "042"
  },
  {
    "code": "KE037209",
    "name": "Shinyalu",
    "countyCode": "037"
  },
  {
    "code": "KE014066",
    "name": "Siakago",
    "countyCode": "014"
  },
  {
    "code": "KE024130",
    "name": "Sigor",
    "countyCode": "024"
  },
  {
    "code": "KE035193",
    "name": "Sigowet/Soin",
    "countyCode": "035"
  },
  {
    "code": "KE039217",
    "name": "Sirisia",
    "countyCode": "039"
  },
  {
    "code": "KE036194",
    "name": "Sotik",
    "countyCode": "036"
  },
  {
    "code": "KE012059",
    "name": "South Imenti",
    "countyCode": "012"
  },
  {
    "code": "KE045262",
    "name": "South Mugirango",
    "countyCode": "045"
  },
  {
    "code": "KE027141",
    "name": "Soy",
    "countyCode": "027"
  },
  {
    "code": "KE047289",
    "name": "Starehe",
    "countyCode": "047"
  },
  {
    "code": "KE043251",
    "name": "Suba North",
    "countyCode": "043"
  },
  {
    "code": "KE043252",
    "name": "Suba South",
    "countyCode": "043"
  },
  {
    "code": "KE032172",
    "name": "Subukia",
    "countyCode": "032"
  },
  {
    "code": "KE044255",
    "name": "Suna East",
    "countyCode": "044"
  },
  {
    "code": "KE044256",
    "name": "Suna West",
    "countyCode": "044"
  },
  {
    "code": "KE008035",
    "name": "Tarbaj",
    "countyCode": "008"
  },
  {
    "code": "KE006023",
    "name": "Taveta",
    "countyCode": "006"
  },
  {
    "code": "KE040225",
    "name": "Teso North",
    "countyCode": "040"
  },
  {
    "code": "KE040226",
    "name": "Teso South",
    "countyCode": "040"
  },
  {
    "code": "KE019094",
    "name": "Tetu",
    "countyCode": "019"
  },
  {
    "code": "KE013062",
    "name": "Tharaka",
    "countyCode": "013"
  },
  {
    "code": "KE022114",
    "name": "Thika Town",
    "countyCode": "022"
  },
  {
    "code": "KE030157",
    "name": "Tiaty",
    "countyCode": "030"
  },
  {
    "code": "KE012055",
    "name": "Tigania East",
    "countyCode": "012"
  },
  {
    "code": "KE012054",
    "name": "Tigania West",
    "countyCode": "012"
  },
  {
    "code": "KE029151",
    "name": "Tinderet",
    "countyCode": "029"
  },
  {
    "code": "KE039224",
    "name": "Tongaren",
    "countyCode": "039"
  },
  {
    "code": "KE027142",
    "name": "Turbo",
    "countyCode": "027"
  },
  {
    "code": "KE023125",
    "name": "Turkana Central",
    "countyCode": "023"
  },
  {
    "code": "KE023128",
    "name": "Turkana East",
    "countyCode": "023"
  },
  {
    "code": "KE023123",
    "name": "Turkana North",
    "countyCode": "023"
  },
  {
    "code": "KE023127",
    "name": "Turkana South",
    "countyCode": "023"
  },
  {
    "code": "KE023124",
    "name": "Turkana West",
    "countyCode": "023"
  },
  {
    "code": "KE041232",
    "name": "Ugenya",
    "countyCode": "041"
  },
  {
    "code": "KE041233",
    "name": "Ugunja",
    "countyCode": "041"
  },
  {
    "code": "KE044257",
    "name": "Uriri",
    "countyCode": "044"
  },
  {
    "code": "KE038211",
    "name": "Vihiga",
    "countyCode": "038"
  },
  {
    "code": "KE006026",
    "name": "Voi",
    "countyCode": "006"
  },
  {
    "code": "KE008034",
    "name": "Wajir East",
    "countyCode": "008"
  },
  {
    "code": "KE008033",
    "name": "Wajir North",
    "countyCode": "008"
  },
  {
    "code": "KE008038",
    "name": "Wajir South",
    "countyCode": "008"
  },
  {
    "code": "KE008036",
    "name": "Wajir West",
    "countyCode": "008"
  },
  {
    "code": "KE039221",
    "name": "Webuye East",
    "countyCode": "039"
  },
  {
    "code": "KE039222",
    "name": "Webuye West",
    "countyCode": "039"
  },
  {
    "code": "KE046271",
    "name": "West Mugirango",
    "countyCode": "046"
  },
  {
    "code": "KE047274",
    "name": "Westlands",
    "countyCode": "047"
  },
  {
    "code": "KE006024",
    "name": "Wundanyi",
    "countyCode": "006"
  },
  {
    "code": "KE016076",
    "name": "Yatta",
    "countyCode": "016"
  }
] as const;
