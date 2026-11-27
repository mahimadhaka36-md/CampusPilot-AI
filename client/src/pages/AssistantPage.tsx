import React, { useEffect, useState } from 'react';
import { Bot, CheckCircle2, Send, Sparkles } from 'lucide-react';
import { AIConversationMessage } from '@campuspilot/shared';
import { apiRequest } from '../lib/api';
import { Button } from '../components/ui/button';
import { Badge, Card, CardContent, Input } from '../components/ui/primitives';

const QUICK_PROMPTS = [
  'What should I study today?',
  'Which assignment should I complete first?',
  'Do I have free time tomorrow?',
  'Can I attend my club meeting without missing a class?',
  'Generate a preparation plan for my DSA examination.',
  'Why is my schedule overloaded?',
  'Reschedule my unfinished tasks.',
  'How many classes can I miss while maintaining 75% attendance?',
];

export function AssistantPage() {
  const [messages, setMessages] = useState<AIConversationMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [actionBanner, setActionBanner] = useState('');

  const load = async () => {
    const res = await apiRequest<{ messages: AIConversationMessage[] }>('/api/assistant/history');
    setMessages(res.messages);
  };

  useEffect(() => {
    load();
  }, []);

  const sendMessage = async (text: string) => {
    if (!text.trim()) return;
    setSending(true);
    setInput('');
    setActionBanner('');
    try {
      const res = await apiRequest<{
        userMessage: AIConversationMessage;
        assistantMessage: AIConversationMessage;
      }>('/api/assistant/chat', {
        method: 'POST',
        body: JSON.stringify({ message: text.trim() }),
      });
      setMessages((prev) => [...prev, res.userMessage, res.assistantMessage]);
    } finally {
      setSending(false);
    }
  };

  const confirmAction = async (messageId: string, actionId: string) => {
    const res = await apiRequest<{ applied: boolean; summary: string }>(
      '/api/assistant/confirm-action',
      {
        method: 'POST',
        body: JSON.stringify({ messageId, actionId }),
      }
    );
    setActionBanner(res.summary || 'Schedule updated successfully.');
    await load();
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-bold flex items-center gap-2">
          <Bot className="h-6 w-6 text-indigo-600" />
          AI Campus Assistant
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          Grounded strictly in your stored timetable, deadlines, attendance, and conflicts. Any
          schedule modification requires your explicit confirmation.
        </p>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {QUICK_PROMPTS.map((q) => (
          <Button
            key={q}
            size="sm"
            variant="outline"
            className="text-xs h-7"
            onClick={() => sendMessage(q)}
            disabled={sending}
          >
            {q}
          </Button>
        ))}
      </div>

      {actionBanner && (
        <div className="rounded-xl border border-emerald-300 bg-emerald-50 dark:bg-emerald-950/30 p-3 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4" />
          {actionBanner}
        </div>
      )}

      <Card className="flex flex-col h-[520px]">
        <CardContent className="flex-1 overflow-y-auto p-5 space-y-4">
          {messages.map((m) => (
            <div
              key={m.id}
              className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
            >
              <div
                className={`max-w-2xl rounded-2xl px-4 py-3 text-sm whitespace-pre-wrap ${
                  m.role === 'user'
                    ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white'
                    : 'bg-secondary/80 text-foreground border border-border'
                }`}
              >
                {m.content}
              </div>

              {m.role === 'assistant' && m.proposed_actions && m.proposed_actions.length > 0 && (
                <div className="mt-2 space-y-2 max-w-xl w-full">
                  {m.proposed_actions.map((act) => (
                    <div
                      key={act.id}
                      className="rounded-xl border border-indigo-500/30 bg-indigo-500/5 p-3 flex items-center justify-between gap-3"
                    >
                      <div className="text-xs">
                        <p className="font-semibold text-indigo-700 dark:text-indigo-300 flex items-center gap-1">
                          <Sparkles className="h-3.5 w-3.5" /> Proposed Schedule Action
                        </p>
                        <p className="text-muted-foreground mt-0.5">{act.summary}</p>
                      </div>
                      {act.applied ? (
                        <Badge className="bg-emerald-100 text-emerald-700 border-emerald-300">
                          Applied
                        </Badge>
                      ) : (
                        <Button size="sm" onClick={() => confirmAction(m.id, act.id)}>
                          Confirm & Apply
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              )}

              <span className="text-[10px] text-muted-foreground mt-1 px-1">
                {new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                {m.role === 'assistant'
                  ? ` • ${m.provider_mode === 'live_ai' ? 'Live AI' : 'Deterministic Engine'}`
                  : ''}
              </span>
            </div>
          ))}
        </CardContent>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage(input);
          }}
          className="border-t border-border p-3 flex gap-2"
        >
          <Input
            placeholder="Ask about your classes, deadlines, free time, attendance, or exam plan..."
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={sending}
          />
          <Button type="submit" disabled={sending || !input.trim()}>
            <Send className="h-4 w-4" />
            {sending ? 'Thinking...' : 'Send'}
          </Button>
        </form>
      </Card>
    </div>
  );
}
