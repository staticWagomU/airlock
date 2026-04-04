import { z } from "zod";

// ModelRef: "provider/model" 形式の文字列型
// スラッシュの前後に最低1文字ずつ必要
export const modelRefSchema = z
  .string()
  .refine(
    (s) => {
      const idx = s.indexOf("/");
      return idx > 0 && idx < s.length - 1;
    },
    { message: "ModelRef must be in 'provider/model' format with non-empty provider and model" },
  );
export type ModelRef = z.infer<typeof modelRefSchema>;

// LLM API タイプ
export const llmApiTypeSchema = z.enum([
  "openai-completions",
  "openai-responses",
  "anthropic-messages",
]);
export type LLMApiType = z.infer<typeof llmApiTypeSchema>;

// 認証モード
export const llmAuthModeSchema = z.enum(["api-key", "oauth", "token"]);
export type LLMAuthMode = z.infer<typeof llmAuthModeSchema>;

// モデル定義
export const llmModelDefinitionSchema = z.object({
  id: z.string(),
  contextWindow: z.number().optional(),
  maxTokens: z.number().optional(),
});
export type LLMModelDefinition = z.infer<typeof llmModelDefinitionSchema>;

// プロバイダ設定
export const llmProviderConfigSchema = z.object({
  id: z.string(),
  api: llmApiTypeSchema,
  baseUrl: z.string(),
  auth: llmAuthModeSchema,
  models: z.array(llmModelDefinitionSchema),
});
export type LLMProviderConfig = z.infer<typeof llmProviderConfigSchema>;
