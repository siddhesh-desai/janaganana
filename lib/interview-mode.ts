import { localized as t } from "./survey/schema";

export const interviewModes = [
  "self",
  "assisted",
  "form",
  "conversation",
] as const;
export type InterviewMode = (typeof interviewModes)[number];
export const modeDetails = {
  conversation: {
    title: t("Conversation Interview", "बातचीत", "बातचीत से इंटरव्यू"),
    description: t(
      "Talk naturally together. Review answers captured from a live transcript.",
      "एकत्र बोला आणि उत्तरांचे पुनरावलोकन करा.",
      "साथ बातचीत करें। लाइव ट्रांसक्रिप्ट से मिले जवाबों की समीक्षा करें।",
    ),
  },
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
      "Dictate text with Wispr Flow, or type and select answers.",
      "Wispr Flow ने मजकूर बोला किंवा उत्तरे लिहा आणि निवडा.",
      "Wispr Flow से टेक्स्ट बोलें या जवाब टाइप करके चुनें।",
    ),
  },
};
export const retryLead = t(
  "Go ahead, try your answer again.",
  "पुन्हा उत्तर सांगा.",
  "फिर से अपना जवाब दें।",
);
