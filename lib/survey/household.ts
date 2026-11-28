import { localized as t, surveySchema } from "./schema";

export const householdSurvey = surveySchema.parse({
  id: "household",
  version: 1,
  title: t("Household interview", "कुटुंब मुलाखत", "परिवार साक्षात्कार"),
  description: t(
    "A census-inspired demo survey. Five simple questions for each household member.",
  ),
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
      max: 30,
      hints: [
        "people",
        "members",
        "household size",
        "लोक",
        "सदस्य",
        "लोग",
        "जण",
      ],
      placeholder: "There are 3 people in our household.",
    },
  ],
  groups: [
    {
      id: "members",
      label: t("Household members", "कुटुंबातील सदस्य", "परिवार के सदस्य"),
      singular: t("Member", "सदस्य", "सदस्य"),
      displayField: "name",
      maxRecords: 30,
      fields: [
        {
          id: "name",
          label: t("Full name", "पूर्ण नाव", "पूरा नाम"),
          question: t(
            "What is this member’s full name?",
            "या सदस्याचे पूर्ण नाव काय आहे?",
            "इस सदस्य का पूरा नाम क्या है?",
          ),
          type: "text",
          hints: ["my name is", "name is", "name", "नाव", "नाम"],
          placeholder: "My name is Ramesh Patil, age 42, occupation is farmer.",
        },
        {
          id: "relation",
          label: t("Relationship", "नाते", "रिश्ता"),
          question: t(
            "How is this person related to the household head?",
            "या सदस्याचे कुटुंबप्रमुखाशी नाते काय आहे?",
            "इस सदस्य का परिवार के मुखिया से क्या रिश्ता है?",
          ),
          type: "select",
          options: [
            {
              value: "head",
              label: t("Head", "कुटुंबप्रमुख", "मुखिया"),
              aliases: ["head", "कुटुंबप्रमुख", "मुखिया"],
            },
            {
              value: "spouse",
              label: t("Spouse", "जोडीदार", "जीवनसाथी"),
              aliases: [
                "spouse",
                "wife",
                "husband",
                "पत्नी",
                "बायको",
                "पती",
                "पति",
              ],
            },
            {
              value: "son",
              label: t("Son", "मुलगा", "बेटा"),
              aliases: ["son", "मुलगा", "बेटा"],
            },
            {
              value: "daughter",
              label: t("Daughter", "मुलगी", "बेटी"),
              aliases: ["daughter", "मुलगी", "बेटी"],
            },
            {
              value: "parent",
              label: t("Parent", "पालक", "माता-पिता"),
              aliases: [
                "parent",
                "mother",
                "father",
                "आई",
                "वडील",
                "माता",
                "पिता",
              ],
            },
            {
              value: "other",
              label: t("Other", "इतर", "अन्य"),
              aliases: ["other", "इतर", "अन्य"],
            },
          ],
        },
        {
          id: "age",
          label: t("Age", "वय", "उम्र"),
          question: t(
            "How old is this member, in completed years?",
            "या सदस्याचे वय किती वर्षे आहे?",
            "इस सदस्य की उम्र कितने पूरे वर्ष है?",
          ),
          type: "integer",
          min: 0,
          max: 125,
          hints: ["age", "aged", "वय", "उम्र", "years old", "वर्ष", "साल"],
        },
        {
          id: "education",
          label: t("Education", "शिक्षण", "शिक्षा"),
          question: t(
            "What is their highest level of education?",
            "या सदस्याचे शिक्षण किती झाले आहे?",
            "इस सदस्य की शिक्षा का स्तर क्या है?",
          ),
          type: "select",
          allowUnknown: true,
          options: [
            {
              value: "not_attended",
              label: t("Not attended", "शाळेत गेले नाही", "स्कूल नहीं गए"),
              aliases: [
                "not attended",
                "never attended",
                "शाळेत गेले नाही",
                "स्कूल नहीं गए",
              ],
            },
            {
              value: "primary",
              label: t("Primary", "प्राथमिक", "प्राथमिक"),
              aliases: ["primary", "प्राथमिक"],
            },
            {
              value: "secondary",
              label: t("Secondary", "दहावी", "दसवीं"),
              aliases: ["secondary", "दहावी", "दसवीं", "10th"],
            },
            {
              value: "higher_secondary",
              label: t("Higher secondary", "बारावी", "बारहवीं"),
              aliases: ["higher secondary", "बारावी", "बारहवीं", "12th"],
            },
            {
              value: "graduate",
              label: t("Graduate", "पदवीधर", "स्नातक"),
              aliases: ["graduate", "पदवीधर", "स्नातक"],
            },
            {
              value: "other",
              label: t("Other", "इतर", "अन्य"),
              aliases: ["other education", "इतर शिक्षण", "अन्य शिक्षा"],
            },
          ],
        },
        {
          id: "occupation",
          label: t("Occupation", "व्यवसाय", "व्यवसाय"),
          question: t(
            "What is this member’s occupation?",
            "या सदस्याचा व्यवसाय काय आहे?",
            "इस सदस्य का व्यवसाय क्या है?",
          ),
          type: "text",
          allowUnknown: true,
          hints: [
            "occupation is",
            "occupation",
            "work as",
            "works as",
            "व्यवसाय",
            "काम",
          ],
          placeholder: "Farmer / teacher / not applicable",
        },
      ],
    },
  ],
  constraints: [
    {
      type: "countEquals",
      fieldId: "memberCount",
      groupId: "members",
      message: t(
        "The household size must match the number of member records.",
        "सदस्य संख्या आणि नोंदी जुळल्या पाहिजेत.",
        "सदस्य संख्या और रिकॉर्ड की संख्या समान होनी चाहिए।",
      ),
    },
    {
      type: "exactlyOne",
      groupId: "members",
      fieldId: "relation",
      value: "head",
      message: t(
        "Choose exactly one household head.",
        "एकच कुटुंबप्रमुख निवडा.",
        "परिवार का एक मुखिया चुनें।",
      ),
    },
  ],
});
