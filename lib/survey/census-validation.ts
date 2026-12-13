import {
  localized as t,
  surveySchema,
  type FieldDefinition,
  type SurveyDefinition,
} from "./schema";

type Choice = [value: string, en: string, hi: string];
const choices = (items: Choice[]) =>
  items.map(([value, en, hi]) => ({
    value,
    label: t(en, en, hi),
    aliases: [en, hi],
  }));
const gender = choices([
  ["male", "Male", "पुरुष"],
  ["female", "Female", "महिला"],
  ["transgender", "Transgender", "ट्रांसजेंडर"],
]);
const yesNo: Choice[] = [
  ["yes", "Yes", "हाँ"],
  ["no", "No", "नहीं"],
];
// App entry choices, not notified Census response codes.
const relationships = choices([
  ["head", "Head", "मुखिया"],
  ["spouse", "Spouse", "पति/पत्नी"],
  ["son", "Son", "बेटा"],
  ["daughter", "Daughter", "बेटी"],
  ["son_in_law", "Son-in-law", "दामाद"],
  ["daughter_in_law", "Daughter-in-law", "बहू"],
  ["grandchild", "Grandchild", "पोता/पोती/नाती/नातिन"],
  ["parent", "Parent", "माता/पिता"],
  ["parent_in_law", "Parent-in-law", "सास/ससुर"],
  ["sibling", "Brother or sister", "भाई/बहन"],
  ["other_relative", "Other relative", "अन्य रिश्तेदार"],
  ["non_relative", "Non-relative", "गैर-रिश्तेदार"],
]).map((option) => ({
  ...option,
  aliases: [
    ...option.aliases,
    ...({
      spouse: ["wife", "husband", "पति", "पत्नी", "जीवनसाथी"],
      grandchild: [
        "grandson",
        "granddaughter",
        "पोता",
        "पोती",
        "नाती",
        "नातिन",
      ],
      parent: ["mother", "father", "माता", "पिता", "माँ"],
      parent_in_law: ["mother-in-law", "father-in-law", "सास", "ससुर"],
      sibling: ["brother", "sister", "भाई", "बहन"],
    }[option.value] ?? []),
  ],
}));
// HLO response categories follow the official 2027 self-enumeration schedule.
// Gazette numbering excludes the schedule's initial enumerator-only Line number.
export const housingOptionsSource =
  "https://censusindia.gov.in/census.website/sites/default/files/2026-04/HLO_SE_Questions_Hindi_English.pdf";
const housingChoices: Record<number, Choice[]> = {
  3: [
    ["mud", "Mud", "मिट्टी"],
    ["wood_bamboo", "Wood/bamboo", "लकड़ी/बांस"],
    ["burnt_brick", "Burnt brick", "पक्की ईंट"],
    ["stone", "Stone", "पत्थर"],
    ["cement", "Cement", "सीमेंट"],
    ["tiles", "Mosaic/floor tiles", "मोजैक/फर्श की टाइलें"],
    ["other", "Any other", "अन्य"],
  ],
  4: [
    ["thatch", "Grass/thatch/bamboo etc.", "घास/फूस/बांस आदि"],
    ["plastic", "Plastic/polythene", "प्लास्टिक/पॉलीथिन"],
    ["mud", "Mud/unburnt brick", "मिट्टी/कच्ची ईंट"],
    ["wood", "Wood", "लकड़ी"],
    ["stone_no_mortar", "Stone not packed with mortar", "बिना गारे का पत्थर"],
    ["stone_mortar", "Stone packed with mortar", "गारे के साथ पत्थर"],
    ["sheets", "G.I./metal/asbestos sheets", "जी.आई./धातु/एस्बेस्टस चादरें"],
    ["brick", "Burnt brick", "पक्की ईंट"],
    ["concrete", "Concrete", "कंक्रीट"],
    ["other", "Any other", "अन्य"],
  ],
  5: [
    [
      "thatch",
      "Grass/thatch/bamboo/wood/mud etc.",
      "घास/फूस/बांस/लकड़ी/मिट्टी आदि",
    ],
    ["plastic", "Plastic/polythene", "प्लास्टिक/पॉलीथिन"],
    ["handmade_tiles", "Handmade tiles", "हस्तनिर्मित टाइलें"],
    ["machine_tiles", "Machine made tiles", "मशीन निर्मित टाइलें"],
    ["brick", "Burnt brick", "पक्की ईंट"],
    ["stone", "Stone", "पत्थर"],
    ["slate", "Slate", "स्लेट"],
    ["sheets", "G.I./metal/asbestos sheets", "जी.आई./धातु/एस्बेस्टस चादरें"],
    ["concrete", "Concrete", "कंक्रीट"],
    ["other", "Any other", "अन्य"],
  ],
  6: [
    ["residence", "Residence", "आवास"],
    ["mixed", "Residence-cum-other use", "आवास-सह-अन्य उपयोग"],
    ["shop", "Shop/office", "दुकान/कार्यालय"],
    ["school", "School/college etc.", "स्कूल/कॉलेज आदि"],
    ["hotel", "Hotel/lodge/guest house etc.", "होटल/लॉज/गेस्ट हाउस आदि"],
    ["hospital", "Hospital/dispensary etc.", "अस्पताल/डिस्पेंसरी आदि"],
    ["factory", "Factory/workshop/workshed etc.", "फैक्ट्री/वर्कशॉप/वर्कशेड आदि"],
    ["worship", "Place of worship", "पूजा स्थल"],
    ["other", "Other non-residential use", "अन्य गैर-आवासीय उपयोग"],
    ["vacant", "Vacant", "खाली"],
  ],
  7: [
    ["good", "Good", "अच्छी"],
    ["livable", "Livable", "रहने योग्य"],
    ["dilapidated", "Dilapidated", "जीर्ण-शीर्ण"],
  ],
  12: [
    ["sc", "Scheduled Caste", "अनुसूचित जाति"],
    ["st", "Scheduled Tribe", "अनुसूचित जनजाति"],
    ["other", "Other", "अन्य"],
  ],
  13: [
    ["owned", "Owned", "अपना"],
    [
      "rented_owns_elsewhere",
      "Rented but has own house elsewhere",
      "किराए पर, पर अन्यत्र अपना मकान है",
    ],
    [
      "rented_no_house",
      "Rented and does not own any house",
      "किराए पर, अपना कोई मकान नहीं",
    ],
    ["other", "Any other", "अन्य"],
  ],
  16: [
    [
      "tap_treated",
      "Tap water from treated source",
      "उपचारित स्रोत से नल का पानी",
    ],
    [
      "tap_untreated",
      "Tap water from untreated source",
      "अनुपचारित स्रोत से नल का पानी",
    ],
    ["well", "Well", "कुआँ"],
    ["handpump", "Hand pump", "हैंडपंप"],
    ["borehole", "Tubewell/borehole", "ट्यूबवेल/बोरहोल"],
    ["spring", "Spring", "झरना"],
    ["river", "River/canal", "नदी/नहर"],
    ["tank", "Tank/pond/lake", "टैंक/तालाब/झील"],
    ["bottled", "Packaged/bottled water", "पैकेट/बोतल का पानी"],
    ["other", "Other sources", "अन्य स्रोत"],
  ],
  17: [
    ["within", "Within the premises", "परिसर के अंदर"],
    ["near", "Near the premises", "परिसर के निकट"],
    ["away", "Away", "दूर"],
  ],
  18: [
    ["electricity", "Electricity", "बिजली"],
    ["kerosene", "Kerosene", "मिट्टी का तेल"],
    ["solar", "Solar", "सौर ऊर्जा"],
    ["oil", "Other oil", "अन्य तेल"],
    ["other", "Any other", "अन्य"],
    ["none", "No lighting", "प्रकाश रहित"],
  ],
  19: [
    ["exclusive", "Exclusively for household use", "केवल परिवार के लिए"],
    ["shared", "Shared with other household", "अन्य परिवार के साथ साझा"],
    ["public", "Public latrine", "सार्वजनिक शौचालय"],
    ["open", "No latrine: open", "शौचालय नहीं: खुले में"],
  ],
  20: [
    ["sewer", "Flush/pour flush: piped sewer system", "फ्लश: पाइप सीवर पद्धति"],
    ["septic", "Flush/pour flush: septic tank", "फ्लश: सेप्टिक टैंक"],
    ["other_flush", "Flush/pour flush: other system", "फ्लश: अन्य पद्धति"],
    [
      "twin_slab",
      "Twin pit: with slab/ventilated improved pit",
      "दो पिट: स्लैब/उन्नत हवादार पिट",
    ],
    [
      "twin_open",
      "Twin pit: without slab/open pit",
      "दो पिट: बिना स्लैब/खुला पिट",
    ],
    [
      "single_slab",
      "Single pit: with slab/ventilated improved pit",
      "एक पिट: स्लैब/उन्नत हवादार पिट",
    ],
    [
      "single_open",
      "Single pit: without slab/open pit",
      "एक पिट: बिना स्लैब/खुला पिट",
    ],
    [
      "human",
      "Service latrine: night soil removed by human",
      "सर्विस शौचालय: व्यक्ति द्वारा सफाई",
    ],
    [
      "animals",
      "Service latrine: serviced by animals",
      "सर्विस शौचालय: जानवरों द्वारा सफाई",
    ],
    [
      "drain",
      "Service latrine: disposed into open drain",
      "सर्विस शौचालय: खुली नाली में निपटान",
    ],
  ],
  21: [
    ["closed", "Closed drainage", "ढकी नाली"],
    ["open", "Open drainage", "खुली नाली"],
    ["none", "No drainage", "कोई नाली नहीं"],
  ],
  22: [
    ["bathroom", "Bathroom", "स्नानगृह"],
    ["enclosure", "Enclosure without roof", "छत के बिना अहाता"],
    ["none", "No bathing facility", "स्नान सुविधा नहीं"],
  ],
  23: [
    ["kitchen_gas", "Kitchen with LPG/PNG", "रसोईघर और एलपीजी/पीएनजी"],
    ["kitchen_no_gas", "Kitchen without LPG/PNG", "रसोईघर, एलपीजी/पीएनजी नहीं"],
    [
      "inside_gas",
      "Inside house, no kitchen, with LPG/PNG",
      "घर के भीतर, रसोईघर नहीं, एलपीजी/पीएनजी है",
    ],
    [
      "inside_no_gas",
      "Inside house, no kitchen, without LPG/PNG",
      "घर के भीतर, रसोईघर और एलपीजी/पीएनजी नहीं",
    ],
    ["outside_gas", "Outside house with LPG/PNG", "घर के बाहर, एलपीजी/पीएनजी है"],
    [
      "outside_no_gas",
      "Outside house without LPG/PNG",
      "घर के बाहर, एलपीजी/पीएनजी नहीं",
    ],
    ["no_cooking", "No cooking", "खाना नहीं पकाते"],
  ],
  24: [
    ["wood", "Firewood", "जलाऊ लकड़ी"],
    ["crop", "Crop residue", "फसल का अवशेष"],
    ["dung", "Cowdung cake", "उपला"],
    ["coal", "Coal/lignite/charcoal", "कोयला/लिग्नाइट/चारकोल"],
    ["kerosene", "Kerosene", "मिट्टी का तेल"],
    ["gas", "LPG/PNG", "एलपीजी/पीएनजी"],
    ["electricity", "Electricity", "बिजली"],
    ["biogas", "Bio-gas", "बायोगैस"],
    ["solar", "Solar", "सौर ऊर्जा"],
    ["other", "Any other", "अन्य"],
  ],
  25: [
    ["radio", "Traditional radio set", "परंपरागत रेडियो सेट"],
    ["mobile", "On mobile/smartphone", "मोबाइल/स्मार्टफोन पर"],
    ["other", "On any other device", "अन्य उपकरण पर"],
    ["none", "No", "नहीं"],
  ],
  26: [
    ["free_dish", "Doordarshan free dish", "दूरदर्शन मुफ्त डिश"],
    ["dth", "Other DTH/dish", "अन्य डीटीएच/डिश"],
    ["cable", "Cable connection", "केबल कनेक्शन"],
    ["other", "Any other", "अन्य"],
    ["none", "No", "नहीं"],
  ],
  27: [
    ["computer", "On laptop/computer", "लैपटॉप/कंप्यूटर पर"],
    ["mobile", "On mobile/smartphone", "मोबाइल/स्मार्टफोन पर"],
    ["other", "On any other device", "अन्य उपकरण पर"],
    ["none", "No", "नहीं"],
  ],
  28: yesNo,
  29: [
    ["landline", "Landline only", "केवल लैंडलाइन"],
    ["smartphone", "Mobile only: smartphone", "केवल मोबाइल: स्मार्टफोन"],
    [
      "basic",
      "Mobile only: other basic mobile",
      "केवल मोबाइल: अन्य बुनियादी मोबाइल",
    ],
    ["both", "Both landline and mobile", "लैंडलाइन और मोबाइल दोनों"],
    ["none", "No", "नहीं"],
  ],
  30: [
    ["bicycle", "Bicycle", "साइकिल"],
    ["motorcycle", "Scooter/motorcycle/moped", "स्कूटर/मोटरसाइकिल/मोपेड"],
    ["both", "Both", "दोनों"],
    ["none", "None", "कोई नहीं"],
  ],
  31: yesNo,
  32: [
    ["rice", "Rice", "चावल"],
    ["wheat", "Wheat", "गेहूँ"],
    ["jowar", "Jowar", "ज्वार"],
    ["bajra", "Bajra", "बाजरा"],
    ["maize", "Maize", "मक्का"],
    ["other", "Any other", "अन्य"],
  ],
};

function enhanceField(
  field: FieldDefinition,
  housing: boolean,
): FieldDefinition {
  const next = { ...field };
  const n = field.officialNumber;
  if (!n) return next;
  if (housing && [1, 2, 8].includes(n)) next.format = "identifier";
  if ((housing && n === 11) || (!housing && n === 3)) {
    next.label = next.question = housing
      ? t(
          "Gender of the head of the household.",
          "कुटुंबप्रमुखाचे लिंग",
          "परिवार के मुखिया का लिंग",
        )
      : t("Gender", "लिंग", "लिंग");
    next.type = "select";
    next.options = gender;
  }
  if (housing && housingChoices[n]) {
    next.type = "select";
    next.options = choices(housingChoices[n]);
  }
  if (!housing) {
    const categorical: Record<number, Choice[]> = {
      5: [
        ["never_married", "Never married", "कभी विवाहित नहीं"],
        ["married", "Currently married", "वर्तमान में विवाहित"],
        ["widowed", "Widowed", "विधवा/विधुर"],
        ["separated", "Separated", "अलग रह रहे"],
        ["divorced", "Divorced", "तलाकशुदा"],
      ],
      18: yesNo,
      24: yesNo,
      40: yesNo,
    };
    if (categorical[n]) {
      next.type = "select";
      next.options = choices(categorical[n]);
    }
    if ([6, 29, 31, 32, 33, 35].includes(n)) {
      next.type = "integer";
      next.min = 0;
      if ([6, 29].includes(n)) next.max = 125;
    }
    if (n === 4) {
      next.officialQuestion = field.question;
      next.label = t("Date of birth", "जन्मतारीख", "जन्म तिथि");
      next.question = t(
        "What is this member’s date of birth?",
        "या सदस्याची जन्मतारीख काय आहे?",
        "इस सदस्य की जन्म तिथि क्या है?",
      );
      next.type = "date";
      next.placeholder = "15 August 1990 or 15/08/1990";
    }
  }
  if ((housing && n === 33) || (!housing && n === 36)) {
    next.format = "mobile";
    next.placeholder = "10 digits";
  }
  if (!housing && n === 37) {
    next.format = "aadhaar";
    next.placeholder = "12 digits";
  }
  // Conditional/availability items can be explicitly marked outside scope.
  next.allowNotApplicable = housing
    ? n >= 7
    : [
        6, 7, 19, 20, 21, 22, 23, 24, 25, 27, 28, 29, 31, 32, 33, 34, 36, 37,
        38, 39,
      ].includes(n);
  if (next.type === "select" && next.allowNotApplicable)
    next.options = [
      ...next.options,
      {
        value: "Not applicable",
        label: t("Not applicable", "लागू नाही", "लागू नहीं"),
        aliases: ["not applicable", "लागू नहीं", "लागू नाही"],
      },
    ];
  return next;
}

export function enhanceCensus(
  definition: SurveyDefinition,
  withRelationshipChoices = false,
): SurveyDefinition {
  const housing = definition.id === "janagananaHouselisting";
  return surveySchema.parse({
    ...definition,
    version: withRelationshipChoices ? 3 : 2,
    source: definition.source && {
      ...definition.source,
      ...(housing ? { responseOptionsUrl: housingOptionsSource } : {}),
    },
    fields: definition.fields.map((f) => enhanceField(f, housing)),
    groups: definition.groups.map((group) => ({
      ...group,
      fields: group.fields.flatMap((f) => {
        const field = enhanceField(f, false);
        if (withRelationshipChoices && f.officialNumber === 2) {
          field.type = "select";
          field.options = relationships;
        }
        if (f.officialNumber !== 4) return [field];
        return [
          field,
          {
            id: "pe4Age",
            label: t(
              "Age (in completed years)",
              "वय (पूर्ण वर्षांत)",
              "आयु (पूर्ण वर्षों में)",
            ),
            question: t(
              "How old is this member, in completed years?",
              "या सदस्याचे वय किती पूर्ण वर्षे आहे?",
              "इस सदस्य की उम्र कितने पूरे वर्ष है?",
            ),
            type: "integer",
            min: 0,
            max: 125,
            allowUnknown: true,
            hints: ["age", "वय", "उम्र"],
          },
        ];
      }),
    })),
  });
}
