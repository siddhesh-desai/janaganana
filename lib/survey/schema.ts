import { z } from "zod";

export const locales = ["en-IN", "mr-IN", "hi-IN"] as const;
export type Locale = (typeof locales)[number];
const id = z
  .string()
  .regex(/^[a-z][a-zA-Z0-9_-]*$/)
  .refine((v) => !["__proto__", "constructor", "prototype"].includes(v));
const text = z.object({
  "en-IN": z.string().min(1),
  "mr-IN": z.string().min(1),
  "hi-IN": z.string().min(1),
});
const option = z.object({
  value: z.string().min(1),
  label: text,
  aliases: z.array(z.string().min(1)).default([]),
});
export const fieldSchema = z.object({
  id,
  officialNumber: z.number().int().positive().optional(),
  officialQuestion: text.optional(),
  label: text,
  question: text,
  type: z.enum(["text", "integer", "select", "date"]),
  allowNotApplicable: z.boolean().default(false),
  format: z.enum(["mobile", "aadhaar", "identifier"]).optional(),
  required: z.boolean().default(true),
  allowUnknown: z.boolean().default(false),
  min: z.number().optional(),
  max: z.number().optional(),
  options: z.array(option).default([]),
  hints: z.array(z.string().min(1)).default([]),
  placeholder: z.string().optional(),
});
const constraintSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("countEquals"),
    fieldId: id,
    groupId: id,
    message: text,
  }),
  z.object({
    type: z.literal("exactlyOne"),
    groupId: id,
    fieldId: id,
    value: z.string(),
    message: text,
  }),
]);
export const surveySchema = z
  .object({
    id,
    version: z.number().int().positive(),
    title: text,
    description: text,
    source: z
      .object({
        title: z.string().min(1),
        url: z.url(),
        notification: z.string().min(1),
        publishedOn: z.string().min(1),
        verifiedOn: z.string().min(1),
        responseOptionsUrl: z.url().optional(),
      })
      .optional(),
    fields: z.array(fieldSchema),
    groups: z.array(
      z.object({
        id,
        label: text,
        singular: text,
        displayField: id,
        maxRecords: z.number().int().min(1).max(100),
        fields: z.array(fieldSchema).min(1),
      }),
    ),
    constraints: z.array(constraintSchema).default([]),
  })
  .superRefine((survey, ctx) => {
    const unique = (ids: string[]) => new Set(ids).size === ids.length;
    if (
      !unique(survey.fields.map((f) => f.id)) ||
      !unique(survey.groups.map((g) => g.id))
    )
      ctx.addIssue({ code: "custom", message: "Duplicate field or group IDs" });
    for (const group of survey.groups) {
      if (
        !unique(group.fields.map((f) => f.id)) ||
        !group.fields.some((f) => f.id === group.displayField)
      )
        ctx.addIssue({
          code: "custom",
          message: "Invalid group fields or display field",
        });
    }
    for (const f of [
      ...survey.fields,
      ...survey.groups.flatMap((g) => g.fields),
    ]) {
      if (
        f.type === "select" &&
        (!f.options.length || !unique(f.options.map((o) => o.value)))
      )
        ctx.addIssue({
          code: "custom",
          message: "Select requires unique options",
        });
      if (f.min !== undefined && f.max !== undefined && f.min > f.max)
        ctx.addIssue({ code: "custom", message: "Invalid bounds" });
    }
    for (const c of survey.constraints) {
      const group = survey.groups.find((g) => g.id === c.groupId);
      if (
        !group ||
        (c.type === "countEquals"
          ? !survey.fields.some(
              (f) => f.id === c.fieldId && f.type === "integer",
            )
          : !group.fields.some(
              (f) =>
                f.id === c.fieldId &&
                f.options.some((o) => o.value === c.value),
            ))
      )
        ctx.addIssue({
          code: "custom",
          message: "Constraint references an invalid field",
        });
    }
  });
export type SurveyDefinition = z.infer<typeof surveySchema>;
export type FieldDefinition = z.infer<typeof fieldSchema>;
export type LocalizedText = z.infer<typeof text>;
export const tr = (text: LocalizedText, locale: Locale) => text[locale];
export const localized = (en: string, mr = en, hi = en): LocalizedText => ({
  "en-IN": en,
  "mr-IN": mr,
  "hi-IN": hi,
});
