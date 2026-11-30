import { enhanceCensus } from "./census-validation";
import { localized as t, surveySchema } from "./schema";

// Exact English notified items, in Gazette order. Hindi is an app translation.
// These notifications specify items, not detailed sub-questions or response codes.
const hloItems = [
  t(
    "Building number (Municipal or local authority or census number).",
    "Building number (Municipal or local authority or census number).",
    "भवन नंबर (नगर या स्थानीय प्राधिकरण अथवा जनगणना नंबर)",
  ),
  t("Census house number.", "Census house number.", "जनगणना मकान नंबर"),
  t(
    "Predominant material of floor of the census house.",
    "Predominant material of floor of the census house.",
    "जनगणना मकान के फर्श में प्रयुक्त प्रमुख सामग्री",
  ),
  t(
    "Predominant material of wall of the census house.",
    "Predominant material of wall of the census house.",
    "जनगणना मकान की दीवार में प्रयुक्त प्रमुख सामग्री",
  ),
  t(
    "Predominant material of roof of the census house.",
    "Predominant material of roof of the census house.",
    "जनगणना मकान की छत में प्रयुक्त प्रमुख सामग्री",
  ),
  t(
    "Ascertain use of census house.",
    "Ascertain use of census house.",
    "जनगणना मकान का उपयोग",
  ),
  t(
    "Condition of the census house.",
    "Condition of the census house.",
    "जनगणना मकान की हालत",
  ),
  t("Household number.", "Household number.", "परिवार क्रमांक"),
  t(
    "Total number of persons normally residing in the household.",
    "Total number of persons normally residing in the household.",
    "परिवार में सामान्यतः रहने वाले व्यक्तियों की कुल संख्या",
  ),
  t(
    "Name of the head of the household.",
    "Name of the head of the household.",
    "परिवार के मुखिया का नाम",
  ),
  t(
    "Sex of the head of the household.",
    "Sex of the head of the household.",
    "परिवार के मुखिया का लिंग",
  ),
  t(
    "Whether the head of the household belongs to Scheduled Caste/Scheduled Tribe/Other.",
    "Whether the head of the household belongs to Scheduled Caste/Scheduled Tribe/Other.",
    "क्या परिवार का मुखिया अनुसूचित जाति/अनुसूचित जनजाति/अन्य से संबंधित है",
  ),
  t(
    "Ownership status of the census house.",
    "Ownership status of the census house.",
    "मकान के स्वामित्व की स्थिति",
  ),
  t(
    "Number of dwelling rooms exclusively in possession of the household.",
    "Number of dwelling rooms exclusively in possession of the household.",
    "परिवार के पास रहने के लिए उपलब्ध कमरों की संख्या",
  ),
  t(
    "Number of married couple(s) living in the household.",
    "Number of married couple(s) living in the household.",
    "परिवार में रहने वाले विवाहित दंपत्तियों की संख्या",
  ),
  t(
    "Main source of drinking water.",
    "Main source of drinking water.",
    "पेयजल का मुख्य स्रोत",
  ),
  t(
    "Availability of drinking water source.",
    "Availability of drinking water source.",
    "पेयजल स्रोत की उपलब्धता",
  ),
  t(
    "Main source of lighting.",
    "Main source of lighting.",
    "प्रकाश का मुख्य स्रोत",
  ),
  t("Access to latrine.", "Access to latrine.", "शौचालय की सुलभता"),
  t("Type of latrine.", "Type of latrine.", "शौचालय का प्रकार"),
  t("Waste water outlet.", "Waste water outlet.", "गंदे पानी की निकासी"),
  t(
    "Availability of bathing facility.",
    "Availability of bathing facility.",
    "स्नानगृह की उपलब्धता",
  ),
  t(
    "Availability of kitchen and LPG/PNG connection.",
    "Availability of kitchen and LPG/PNG connection.",
    "रसोईघर और एलपीजी/पीएनजी कनेक्शन की उपलब्धता",
  ),
  t(
    "Main fuel used for cooking.",
    "Main fuel used for cooking.",
    "खाना पकाने के लिए प्रयुक्त मुख्य ईंधन",
  ),
  t("Radio/Transistor.", "Radio/Transistor.", "रेडियो/ट्रांजिस्टर"),
  t("Television.", "Television.", "टेलीविजन"),
  t("Access to internet.", "Access to internet.", "इंटरनेट सुविधा"),
  t("Laptop/Computer.", "Laptop/Computer.", "लैपटॉप/कंप्यूटर"),
  t(
    "Telephone/Mobile Phone/Smartphone.",
    "Telephone/Mobile Phone/Smartphone.",
    "टेलीफोन/मोबाइल फोन/स्मार्ट फोन",
  ),
  t(
    "Bicycle/Scooter/Motorcycle/Moped.",
    "Bicycle/Scooter/Motorcycle/Moped.",
    "साइकिल/स्कूटर/मोटरसाइकिल/मोपेड",
  ),
  t("Car/Jeep/Van.", "Car/Jeep/Van.", "कार/जीप/वैन"),
  t(
    "Main Cereal consumed in the household.",
    "Main Cereal consumed in the household.",
    "परिवार द्वारा उपभोग किया जाने वाला मुख्य अनाज",
  ),
  t(
    "Mobile Number (for census related communications only).",
    "Mobile Number (for census related communications only).",
    "मोबाइल नंबर (केवल जनगणना संबंधी संचार के लिए)",
  ),
];

const peItems = [
  t("Name of the person", "Name of the person", "व्यक्ति का नाम"),
  t("Relationship to head", "Relationship to head", "मुखिया से संबंध"),
  t("Sex", "Sex", "लिंग"),
  t(
    "Date of Birth and Age (in completed years)",
    "Date of Birth and Age (in completed years)",
    "जन्म तिथि और आयु (पूर्ण वर्षों में)",
  ),
  t("Current Marital Status", "Current Marital Status", "वर्तमान वैवाहिक स्थिति"),
  t(
    "Age at Marriage (in completed years)",
    "Age at Marriage (in completed years)",
    "विवाह के समय आयु (पूर्ण वर्षों में)",
  ),
  t("Spouse Name", "Spouse Name", "पति/पत्नी का नाम"),
  t("Nationality as declared", "Nationality as declared", "घोषित राष्ट्रीयता"),
  t("Religion", "Religion", "धर्म"),
  t(
    "Scheduled Caste (SC)/ Scheduled Tribe (ST)/Caste",
    "Scheduled Caste (SC)/ Scheduled Tribe (ST)/Caste",
    "अनुसूचित जाति (अ.जा.)/अनुसूचित जनजाति (अ.ज.जा.)/जाति",
  ),
  t("Father’s Particulars", "Father’s Particulars", "पिता का विवरण"),
  t("Mother’s Particulars", "Mother’s Particulars", "माता का विवरण"),
  t("Disability", "Disability", "निःशक्तता"),
  t(
    "Mother Tongue and other languages known",
    "Mother Tongue and other languages known",
    "मातृभाषा एवं अन्य भाषाओं का ज्ञान",
  ),
  t(
    "Literacy and digital literacy status",
    "Literacy and digital literacy status",
    "साक्षरता एवं डिजिटल साक्षरता की स्थिति",
  ),
  t(
    "Status of attendance in educational institution",
    "Status of attendance in educational institution",
    "शैक्षणिक संस्थान में शिक्षा ग्रहण की स्थिति",
  ),
  t(
    "Highest educational level attained and Stream/Discipline",
    "Highest educational level attained and Stream/Discipline",
    "प्राप्त शिक्षा का उच्चतम स्तर तथा संकाय/विषय",
  ),
  t(
    "Worked any time during last year",
    "Worked any time during last year",
    "पिछले वर्ष किसी भी समय कोई कामकाज किया",
  ),
  t(
    "Category of economic activity",
    "Category of economic activity",
    "आर्थिक कार्यकलाप की श्रेणी",
  ),
  t("Occupation", "Occupation", "व्यवसाय"),
  t(
    "Nature of industry, trade or service",
    "Nature of industry, trade or service",
    "उद्योग, व्यापार अथवा सेवा का स्वरूप",
  ),
  t("Class of worker", "Class of worker", "कर्मी का वर्ग"),
  t(
    "Non-economic activity (for marginal, semi-marginal and non-worker)",
    "Non-economic activity (for marginal, semi-marginal and non-worker)",
    "गैर-आर्थिक कार्यकलाप (अल्पकालिक, अर्द्ध-अल्पकालिक और गैर कर्मी के लिए)",
  ),
  t(
    "Seeking or available for work (for marginal, semi-marginal and non-worker)",
    "Seeking or available for work (for marginal, semi-marginal and non-worker)",
    "काम की खोज में अथवा काम के लिए उपलब्ध (अल्पकालिक, अर्द्ध-अल्पकालिक और गैर कर्मी के लिए)",
  ),
  t(
    "Travel to place of work",
    "Travel to place of work",
    "कार्यस्थल तक की यात्रा",
  ),
  t("Birth place", "Birth place", "जन्म स्थान"),
  t("Place of last residence", "Place of last residence", "पूर्व निवास स्थान"),
  t("Reason for migration", "Reason for migration", "स्थान परिवर्तन का कारण"),
  t(
    "Duration of stay in this village/town since last migration",
    "Duration of stay in this village/town since last migration",
    "स्थान परिवर्तन के पश्चात इस गाँव/नगर में निवास की अवधि",
  ),
  t(
    "Permanent Residential Address",
    "Permanent Residential Address",
    "स्थायी निवास स्थान का पता",
  ),
  t(
    "Number of children surviving at present (for currently married, widowed, divorced and separated women only)",
    "Number of children surviving at present (for currently married, widowed, divorced and separated women only)",
    "वर्तमान में जीवित बच्चों की संख्या (केवल वर्तमान में विवाहित, विधवा, तलाकशुदा और संबंध विच्छेदित महिला के लिए)",
  ),
  t(
    "Number of children ever born alive (for currently married, widowed, divorced and separated women only)",
    "Number of children ever born alive (for currently married, widowed, divorced and separated women only)",
    "कभी भी जीवित पैदा हुए बच्चों की संख्या (केवल वर्तमान में विवाहित, विधवा, तलाकशुदा और संबंध विच्छेदित महिला के लिए)",
  ),
  t(
    "Number of children born alive during last one year (for currently married women only)",
    "Number of children born alive during last one year (for currently married women only)",
    "पिछले एक वर्ष के दौरान जीवित पैदा हुए बच्चों की संख्या (केवल वर्तमान में विवाहित महिला के लिए)",
  ),
  t(
    "Place of Covid-19 Vaccination",
    "Place of Covid-19 Vaccination",
    "कोविड-19 टीकाकरण का स्थान",
  ),
  t(
    "Total number of Bank Accounts",
    "Total number of Bank Accounts",
    "बैंक खातों की कुल संख्या",
  ),
  t(
    "Mobile Number (if available)",
    "Mobile Number (if available)",
    "मोबाइल नंबर (यदि उपलब्ध हो)",
  ),
  t(
    "Aadhaar Number (if available)",
    "Aadhaar Number (if available)",
    "आधार नंबर (यदि उपलब्ध हो)",
  ),
  t(
    "Voter ID Number (if available)",
    "Voter ID Number (if available)",
    "वोटर आईडी नंबर (यदि उपलब्ध हो)",
  ),
  t(
    "Passport Number (if Indian Passport holder)",
    "Passport Number (if Indian Passport holder)",
    "पासपोर्ट नंबर (यदि भारतीय पासपोर्ट धारक हैं)",
  ),
  t(
    "Availability of Driving License",
    "Availability of Driving License",
    "ड्राइविंग लाइसेंस की उपलब्धता",
  ),
];

function fields(
  items: ReturnType<typeof t>[],
  prefix: string,
  integers: number[],
) {
  return items.map((item, index) => ({
    id: `${prefix}${index + 1}`,
    officialNumber: index + 1,
    label: item,
    question: item,
    type: integers.includes(index + 1) ? "integer" : "text",
    ...(integers.includes(index + 1) ? { min: 0 } : {}),
    allowUnknown: true,
  }));
}

const houselistingV1 = surveySchema.parse({
  id: "janagananaHouselisting",
  version: 1,
  title: t(
    "Houselisting and Housing Census",
    "मकानसूचीकरण आणि घरगणना",
    "मकानसूचीकरण तथा मकानों की गणना",
  ),
  description: t(
    "Phase I · 33 notified items about the house, household, amenities and assets.",
    undefined,
    "प्रथम चरण · मकान, परिवार, सुविधाओं और संपत्तियों से संबंधित 33 अधिसूचित मदें।",
  ),
  source: {
    title: "Office of the Registrar General & Census Commissioner, India",
    url: "https://censusindia.gov.in/nada/index.php/catalog/47094",
    notification: "S.O. 353(E)",
    publishedOn: "2026-01-22",
    verifiedOn: "2026-11-30",
  },
  fields: fields(hloItems, "hlo", [9, 14, 15]),
  groups: [],
});

const populationV1 = surveySchema.parse({
  id: "janagananaPopulation",
  version: 1,
  title: t("Population Enumeration", "लोकसंख्या गणना", "जनसंख्या गणना"),
  description: t(
    "Phase II · 40 notified items for each person, covering demographic, education, work and migration details.",
    undefined,
    "द्वितीय चरण · प्रत्येक व्यक्ति के लिए जनसांख्यिकी, शिक्षा, कामकाज और स्थान परिवर्तन से संबंधित 40 अधिसूचित मदें।",
  ),
  source: {
    title: "Office of the Registrar General & Census Commissioner, India",
    url: "https://censusindia.gov.in/nada/index.php/catalog/47163",
    notification: "S.O. 4505(E)",
    publishedOn: "2026-08-14",
    verifiedOn: "2026-11-30",
  },
  // App setup field, deliberately excluded from official numbering.
  fields: [
    {
      id: "memberCount",
      label: t("Household size", "कुटुंबातील सदस्य", "परिवार के सदस्य"),
      question: t(
        "How many people live in this household?",
        "तुमच्या घरात किती लोक राहतात?",
        "आपके घर में कितने लोग रहते हैं?",
      ),
      type: "integer",
      min: 1,
      max: 100,
      hints: ["people", "members", "household size", "लोग", "सदस्य"],
    },
  ],
  groups: [
    {
      id: "members",
      label: t("Household members", "कुटुंबातील सदस्य", "परिवार के सदस्य"),
      singular: t("Member", "सदस्य", "सदस्य"),
      displayField: "pe1",
      maxRecords: 100,
      // Conditional items accept Unknown/Declined; enter Not applicable when outside scope.
      fields: fields(peItems, "pe", [35]),
    },
  ],
  constraints: [
    {
      type: "countEquals",
      fieldId: "memberCount",
      groupId: "members",
      message: t(
        "The household size must match the number of member records.",
        undefined,
        "सदस्य संख्या और रिकॉर्ड की संख्या समान होनी चाहिए।",
      ),
    },
  ],
});

const populationV3 = enhanceCensus(populationV1, true);

export const houselistingSurvey = enhanceCensus(houselistingV1);
// Keep official IDs and numbering stable when temporarily omitting an item.
const populationV4 = surveySchema.parse({
  ...populationV3,
  version: 4,
  description: t(
    "Phase II · 39 selected notified items for each person, covering demographic, education, work and migration details.",
    undefined,
    "द्वितीय चरण · प्रत्येक व्यक्ति के लिए जनसांख्यिकी, शिक्षा, कामकाज और स्थान परिवर्तन से संबंधित 39 चयनित अधिसूचित मदें।",
  ),
  groups: populationV3.groups.map((group) => ({
    ...group,
    fields: group.fields.filter((field) => field.id !== "pe11"),
  })),
});
const populationV5 = surveySchema.parse({
  ...populationV4,
  version: 5,
  description: t(
    "Phase II · 38 selected notified items for each person, covering demographic, education, work and migration details.",
    undefined,
    "द्वितीय चरण · प्रत्येक व्यक्ति के लिए जनसांख्यिकी, शिक्षा, कामकाज और स्थान परिवर्तन से संबंधित 38 चयनित अधिसूचित मदें।",
  ),
  groups: populationV4.groups.map((group) => ({
    ...group,
    fields: group.fields
      .filter((field) => field.id !== "pe12")
      .map((field) =>
        field.id === "pe13"
          ? {
              ...field,
              officialQuestion: field.question,
              question: t(
                "Does this member have a disability?",
                "या सदस्याला दिव्यांगत्व आहे का?",
                "क्या इस सदस्य को कोई दिव्यांगता है?",
              ),
              type: "select",
              options: [
                { value: "yes", label: t("Yes", "होय", "हाँ") },
                { value: "no", label: t("No", "नाही", "नहीं") },
              ],
            }
          : field,
      ),
  })),
});
// App entry categories, not official Census response codes. Keep prior versions
// unchanged so saved interviews retain their original free-text answers.
const populationChoices: Record<number, [string, string, string, string][]> = {
  15: [
    [
      "literate_digital",
      "Literate and digitally literate",
      "साक्षर आणि डिजिटल साक्षर",
      "साक्षर और डिजिटल साक्षर",
    ],
    [
      "literate_not_digital",
      "Literate, not digitally literate",
      "साक्षर, डिजिटल साक्षर नाही",
      "साक्षर, डिजिटल साक्षर नहीं",
    ],
    [
      "not_literate_digital",
      "Not literate, digitally literate",
      "निरक्षर, डिजिटल साक्षर",
      "निरक्षर, डिजिटल साक्षर",
    ],
    [
      "neither",
      "Neither literate nor digitally literate",
      "साक्षर किंवा डिजिटल साक्षर नाही",
      "न साक्षर, न डिजिटल साक्षर",
    ],
  ],
  16: [
    [
      "attending",
      "Currently attending",
      "सध्या शिक्षण घेत आहे",
      "वर्तमान में शिक्षा ग्रहण कर रहे हैं",
    ],
    [
      "attended_before",
      "Attended previously, not attending now",
      "पूर्वी शिक्षण घेतले, सध्या घेत नाही",
      "पहले शिक्षा ग्रहण की, अब नहीं कर रहे हैं",
    ],
    [
      "never_attended",
      "Never attended",
      "कधीही शिक्षण घेतले नाही",
      "कभी शिक्षा ग्रहण नहीं की",
    ],
  ],
  19: [
    ["cultivator", "Cultivator", "शेतकरी", "काश्तकार"],
    ["agricultural_labourer", "Agricultural labourer", "शेतमजूर", "खेतिहर मजदूर"],
    [
      "household_industry",
      "Household industry worker",
      "घरगुती उद्योगातील कामगार",
      "घरेलू उद्योग में कर्मी",
    ],
    ["other_worker", "Other worker", "इतर कामगार", "अन्य कर्मी"],
  ],
  22: [
    ["employer", "Employer", "नियोक्ता", "नियोक्ता"],
    ["employee", "Employee", "कर्मचारी", "कर्मचारी"],
    [
      "own_account",
      "Self-employed / own-account worker",
      "स्वयंरोजगार",
      "स्वरोजगार / स्वयं का काम",
    ],
    [
      "unpaid_family",
      "Unpaid family worker",
      "विनावेतन कौटुंबिक कामगार",
      "अवैतनिक पारिवारिक कर्मी",
    ],
    ["other", "Other", "इतर", "अन्य"],
  ],
  23: [
    ["student", "Student", "विद्यार्थी", "विद्यार्थी"],
    ["household_duties", "Household duties", "घरकाम", "घरेलू कार्य"],
    ["dependent", "Dependent", "अवलंबित", "आश्रित"],
    [
      "pensioner",
      "Pensioner / retired",
      "निवृत्त / निवृत्तीवेतनधारक",
      "पेंशनभोगी / सेवानिवृत्त",
    ],
    [
      "rentier",
      "Living on rent or investment income",
      "भाडे किंवा गुंतवणुकीच्या उत्पन्नावर निर्वाह",
      "किराये या निवेश की आय पर निर्वाह",
    ],
    [
      "other",
      "Other non-economic activity",
      "इतर गैर-आर्थिक कार्य",
      "अन्य गैर-आर्थिक कार्य",
    ],
  ],
  28: [
    ["work", "Work / employment", "काम / रोजगार", "काम / रोजगार"],
    ["business", "Business", "व्यवसाय", "व्यापार"],
    ["education", "Education", "शिक्षण", "शिक्षा"],
    ["marriage", "Marriage", "विवाह", "विवाह"],
    [
      "moved_with_household",
      "Moved with household",
      "कुटुंबासोबत स्थलांतर",
      "परिवार के साथ स्थान परिवर्तन",
    ],
    [
      "after_birth",
      "Moved after birth",
      "जन्मानंतर स्थलांतर",
      "जन्म के बाद स्थान परिवर्तन",
    ],
    ["other", "Other reason", "इतर कारण", "अन्य कारण"],
  ],
};

export const populationSurvey = surveySchema.parse({
  ...populationV5,
  version: 6,
  groups: populationV5.groups.map((group) => ({
    ...group,
    fields: group.fields.map((field) => {
      const entries = populationChoices[field.officialNumber ?? 0];
      if (!entries) return field;
      return {
        ...field,
        type: "select",
        options: [
          ...entries.map(([value, en, mr, hi]) => ({
            value,
            label: t(en, mr, hi),
            aliases: [],
          })),
          ...(field.allowNotApplicable
            ? [
                {
                  value: "Not applicable",
                  label: t("Not applicable", "लागू नाही", "लागू नहीं"),
                  aliases: ["n/a"],
                },
              ]
            : []),
        ],
      };
    }),
  })),
});

export const legacyCensusSurveys = [
  houselistingV1,
  populationV1,
  enhanceCensus(populationV1),
  populationV3,
  populationV4,
  populationV5,
];
export const censusSurveys = [houselistingSurvey, populationSurvey];
