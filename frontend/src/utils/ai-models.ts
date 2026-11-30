import type { AiModelOption, AiTask } from '../api/admin.api';

export const AI_TASK_LABELS: Record<AiTask, { label: string; hint: string }> = {
  chat: { label: 'Chat', hint: 'The conversation on Add recipe → AI. Needs image input.' },
  recipe: { label: 'Save chat as recipe', hint: 'Turns the chat into a recipe. Needs image input and structured output.' },
  capture: { label: 'Capture with AI', hint: 'Reads a web page into a recipe. Needs structured output.' },
  rework: { label: 'Rework recipe', hint: 'Translates, scales or adapts a saved recipe. Needs structured output.' },
};

/** "$0.30 / $2.50" per million tokens, or null when either price is unknown. */
export function formatModelPrice(model: Pick<AiModelOption, 'promptPrice' | 'completionPrice'>): string | null {
  const { promptPrice: input, completionPrice: output } = model;
  if (input === null || output === null) return null;
  if (input === 0 && output === 0) return 'free';
  const usd = (n: number) => `$${n > 0 && n < 0.1 ? n.toPrecision(2) : n.toFixed(2)}`;
  return `${usd(input)} / ${usd(output)}`;
}

/** The text of a model's dropdown option. */
export function modelOptionLabel(model: AiModelOption): string {
  const title = model.name === model.id ? model.id : `${model.name} (${model.id})`;
  return [title, formatModelPrice(model)].filter(Boolean).join(' · ');
}

/** Whether a model can do every one of these tasks. */
export function modelFits(model: AiModelOption, needs: { images: boolean; structuredOutput: boolean }[]): boolean {
  return needs.every((n) => (!n.images || model.images) && (!n.structuredOutput || model.structuredOutput));
}
