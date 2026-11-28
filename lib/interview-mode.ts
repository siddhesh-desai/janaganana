import { localized as t } from "./survey/schema";

export const interviewModes = ["self", "assisted", "form"] as const;
export type InterviewMode = (typeof interviewModes)[number];
export const modeDetails = {
  self: {
    title: t("Self voice", "स्वतः आवाजातून", "खुद आवाज़ से"),
    description: t(
      "The assistant asks aloud. You speak your answers.",
      "सहाय्यक प्रश्न विचारतो. तुम्ही उत्तर बोला.",
      "सहायक सवाल पूछता है। आप बोलकर जवाब दें।",
    ),
  },
  assisted: {
    title: t("Assisted voice", "मदतीसह आवाजातून", "मदद के साथ आवाज़"),
    description: t(
      "Read the question, or have someone ask it. Tap the mic to answer.",
      "प्रश्न वाचा किंवा कोणाला विचारायला सांगा. उत्तरासाठी माइक दाबा.",
      "सवाल पढ़ें या किसी से पूछने को कहें। जवाब देने के लिए माइक दबाएं।",
    ),
  },
  form: {
    title: t("Form entry", "फॉर्म भरा", "फॉर्म भरें"),
    description: t(
      "Type and select answers. Ideal for an enumerator entering details.",
      "उत्तरे लिहा आणि निवडा. माहिती नोंदवणाऱ्या व्यक्तीसाठी.",
      "जवाब लिखें और चुनें। गणनाकर्मी विवरण भर सकता है।",
    ),
  },
};
export const retryLead = t(
  "Go ahead, try your answer again.",
  "पुन्हा उत्तर सांगा.",
  "फिर से अपना जवाब दें।",
);
