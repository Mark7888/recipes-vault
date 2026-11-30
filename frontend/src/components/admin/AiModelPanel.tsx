import { useState } from 'react';
import { Badge, Box, Button, Code, Heading, HStack, NativeSelect, Spinner, Switch, Text, VStack } from '@chakra-ui/react';
import type { AiModelOption, AiModelSettings, AiModelsView, AiTask } from '../../api/admin.api';
import { useAdminAiModels, useRefreshAdminAiModels, useSaveAdminAiModels } from '../../hooks/useAdmin';
import { AI_TASK_LABELS, modelFits, modelOptionLabel } from '../../utils/ai-models';
import { getErrorMessage } from '../../utils/errors';
import { formatDateTime } from '../../utils/date';

interface PickerProps {
  view: AiModelsView;
  label: string;
  hint?: string;
  tasks: AiTask[];
  value: string | null;
  onChange: (id: string | null) => void;
  /** The saved pick for these tasks is no longer on offer. */
  unavailable: boolean;
}

function ModelPicker({ view, label, hint, tasks, value, onChange, unavailable }: PickerProps) {
  const needs = view.tasks.filter((t) => tasks.includes(t.key));
  const choices = view.models.filter((m) => m.id !== view.defaultModel && modelFits(m, needs));
  // A pick that dropped off the list stays visible, so the admin sees what is
  // stored rather than a select that silently shows the default.
  const stale = value && value !== view.defaultModel && !choices.some((m) => m.id === value) ? value : null;

  return (
    <Box>
      <Text fontSize="sm" fontWeight="medium" mb={1}>{label}</Text>
      <NativeSelect.Root size="sm" w="full">
        <NativeSelect.Field
          aria-label={label}
          value={value ?? ''}
          onChange={(e) => onChange(e.target.value || null)}
        >
          <option value="">Default — {view.defaultModel}</option>
          {stale && <option value={stale}>{stale} (not available)</option>}
          {choices.map((m: AiModelOption) => (
            <option key={m.id} value={m.id}>{modelOptionLabel(m)}</option>
          ))}
        </NativeSelect.Field>
        <NativeSelect.Indicator />
      </NativeSelect.Root>
      {hint && <Text fontSize="xs" color="fg.muted" mt={1}>{hint}</Text>}
      {unavailable && (
        <Text fontSize="xs" color="fg.warning" mt={1}>
          The saved model is no longer on offer, so the default is answering instead.
        </Text>
      )}
    </Box>
  );
}

export function AiModelPanel({ token }: { token: string }) {
  const query = useAdminAiModels(token);
  const save = useSaveAdminAiModels(token);
  const refresh = useRefreshAdminAiModels(token);
  const [draft, setDraft] = useState<AiModelSettings | null>(null);
  const [error, setError] = useState('');

  const view = query.data;
  if (query.isLoading) {
    return <HStack gap={2}><Spinner size="sm" /><Text fontSize="sm" color="fg.muted">Loading models…</Text></HStack>;
  }
  if (!view) return null;
  if (!view.configured) {
    return (
      <Text fontSize="sm" color="fg.muted">
        The assistant is off on this server: set <Code>OPENROUTER_API_KEY</Code> to turn it on.
      </Text>
    );
  }

  const settings = draft ?? view.settings;
  const dirty = draft !== null && JSON.stringify(draft) !== JSON.stringify(view.settings);
  const savedUnavailable = (tasks: AiTask[]) => !dirty && tasks.some((t) => view.effective[t].unavailable);
  const offeredCount = view.models.length - 1;

  async function handleSave() {
    setError('');
    try {
      await save.mutateAsync(settings);
      setDraft(null);
    } catch (err) {
      setError(getErrorMessage(err, 'Could not save the model settings'));
    }
  }

  async function handleRefresh() {
    setError('');
    try {
      await refresh.mutateAsync();
    } catch (err) {
      setError(getErrorMessage(err, 'Could not refresh the model list'));
    }
  }

  return (
    <VStack align="stretch" gap={4} p={4} borderWidth="1px" borderRadius="lg">
      <Box>
        {view.patterns.length === 0 ? (
          <Text fontSize="sm" color="fg.muted">
            Only the default model is offered. Set <Code>OPENROUTER_MODELS</Code> on the server
            (for example <Code>google/gemini-*-flash*</Code>) to choose between models.
          </Text>
        ) : (
          <HStack justify="space-between" align="start" gap={3} flexWrap="wrap">
            <Text fontSize="sm" color="fg.muted" flex="1" minW="240px">
              {view.catalog.loaded
                ? `${offeredCount} model${offeredCount === 1 ? '' : 's'} match `
                : 'Waiting for OpenRouter\'s model list, matching '}
              {view.patterns.map((p, i) => <span key={p}>{i > 0 && ', '}<Code>{p}</Code></span>)}
              {view.catalog.fetchedAt && `. List updated ${formatDateTime(view.catalog.fetchedAt)}.`}
            </Text>
            <Button size="xs" variant="outline" loading={refresh.isPending} onClick={handleRefresh}>
              Refresh list
            </Button>
          </HStack>
        )}
        {view.catalog.error && (
          <Text fontSize="xs" color="fg.warning" mt={1}>
            The last attempt to fetch the model list failed{view.catalog.loaded ? '; showing the previous list' : ''}.
          </Text>
        )}
      </Box>

      <Switch.Root
        checked={settings.mode === 'advanced'}
        onCheckedChange={(e) => setDraft({ ...settings, mode: e.checked ? 'advanced' : 'single' })}
        size="sm"
      >
        <Switch.HiddenInput />
        <Switch.Control />
        <Switch.Label>Advanced: a model per task</Switch.Label>
      </Switch.Root>

      {settings.mode === 'single' ? (
        <ModelPicker
          view={view}
          label="Model"
          hint="Used for everything the assistant does. Only models with image input and structured output are listed."
          tasks={view.tasks.map((t) => t.key)}
          value={settings.single}
          onChange={(id) => setDraft({ ...settings, single: id })}
          unavailable={savedUnavailable(view.tasks.map((t) => t.key))}
        />
      ) : (
        view.tasks.map(({ key }) => (
          <ModelPicker
            key={key}
            view={view}
            label={AI_TASK_LABELS[key].label}
            hint={AI_TASK_LABELS[key].hint}
            tasks={[key]}
            value={settings.tasks[key]}
            onChange={(id) => setDraft({ ...settings, tasks: { ...settings.tasks, [key]: id } })}
            unavailable={savedUnavailable([key])}
          />
        ))
      )}

      {error && <Text fontSize="sm" color="fg.error">{error}</Text>}

      <HStack justify="space-between" gap={2} flexWrap="wrap">
        <Text fontSize="xs" color="fg.subtle">
          Prices are USD per million input / output tokens. If a picked model fails,
          OpenRouter retries the request on the default.
        </Text>
        <HStack gap={2}>
          {dirty && <Button size="sm" variant="ghost" onClick={() => setDraft(null)}>Discard</Button>}
          <Button size="sm" colorPalette="green" disabled={!dirty} loading={save.isPending} onClick={handleSave}>
            Save
          </Button>
        </HStack>
      </HStack>
    </VStack>
  );
}

export function AiModelSection({ token }: { token: string }) {
  return (
    <Box mt={10}>
      <HStack gap={2} mb={1}>
        <Heading size="md">AI model</Heading>
        <Badge size="sm" colorPalette="gray">OpenRouter</Badge>
      </HStack>
      <Text fontSize="sm" color="fg.muted" mb={4}>
        Which model the assistant runs on. Changes apply to the next request, with no restart.
      </Text>
      <AiModelPanel token={token} />
    </Box>
  );
}
