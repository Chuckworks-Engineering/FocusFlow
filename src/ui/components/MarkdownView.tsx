/** Renders a note's Markdown (see src/domain/markdown.ts) with native text. Checklist items can be ticked. */
import { useMemo } from 'react';
import { Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { type Block, type Inline, inlineText, parseMarkdown } from '../../domain/markdown';
import { Icon } from '../primitives';
import { font, radius, space, useTheme } from '../theme';

const MONO = Platform.select({ web: 'ui-monospace, Menlo, Consolas, monospace', default: 'monospace' });

function InlineText({ xs, color }: { xs: Inline[]; color: string }) {
  const t = useTheme();
  return (
    <>
      {xs.map((x, i) => {
        switch (x.kind) {
          case 'text':
            return <Text key={i}>{x.text}</Text>;
          case 'code':
            return (
              <Text key={i} style={{ fontFamily: MONO, backgroundColor: t.surfaceAlt, fontSize: font.body - 1 }}>
                {x.text}
              </Text>
            );
          case 'bold':
            return (
              <Text key={i} style={{ fontWeight: '700' }}>
                <InlineText xs={x.children} color={color} />
              </Text>
            );
          case 'italic':
            return (
              <Text key={i} style={{ fontStyle: 'italic' }}>
                <InlineText xs={x.children} color={color} />
              </Text>
            );
          case 'strike':
            return (
              <Text key={i} style={{ textDecorationLine: 'line-through' }}>
                <InlineText xs={x.children} color={color} />
              </Text>
            );
          case 'link':
            return (
              <Text
                key={i}
                style={{ color: t.accent, textDecorationLine: 'underline' }}
                accessibilityRole="link"
                onPress={() => /^https?:\/\//i.test(x.href) && Linking.openURL(x.href).catch(() => {})}
              >
                <InlineText xs={x.children} color={t.accent} />
              </Text>
            );
        }
      })}
    </>
  );
}

export function MarkdownView({ source, onToggleCheck }: { source: string; onToggleCheck?: (line: number) => void }) {
  const t = useTheme();
  const blocks = useMemo(() => parseMarkdown(source), [source]);
  const body = { color: t.text, fontSize: font.body, lineHeight: 23 };

  const render = (b: Block) => {
    switch (b.kind) {
      case 'heading': {
        const size = b.level === 1 ? 24 : b.level === 2 ? 20 : 17;
        return (
          <Text key={b.line} accessibilityRole="header" style={[body, { fontSize: size, lineHeight: size * 1.3, fontWeight: '700', marginTop: space.sm }]}>
            <InlineText xs={b.inline} color={t.text} />
          </Text>
        );
      }
      case 'paragraph':
        return (
          <Text key={b.line} style={body}>
            <InlineText xs={b.inline} color={t.text} />
          </Text>
        );
      case 'bullet':
      case 'numbered':
        return (
          <View key={b.line} style={[styles.item, { paddingLeft: b.depth * 18 }]}>
            <Text style={[body, styles.marker, { color: t.textSecondary }]}>{b.kind === 'bullet' ? '•' : `${b.n}.`}</Text>
            <Text style={[body, { flex: 1 }]}>
              <InlineText xs={b.inline} color={t.text} />
            </Text>
          </View>
        );
      case 'check':
        return (
          <Pressable
            key={b.line}
            onPress={() => onToggleCheck?.(b.line)}
            disabled={!onToggleCheck}
            style={[styles.item, { paddingLeft: b.depth * 18 }]}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: b.checked }}
            accessibilityLabel={inlineText(b.inline)}
          >
            <Icon name={b.checked ? 'checkbox' : 'square-outline'} size={20} color={b.checked ? t.accent : t.textSecondary} style={{ marginTop: 1 }} />
            <Text style={[body, { flex: 1 }, b.checked && { color: t.textTertiary, textDecorationLine: 'line-through' }]}>
              <InlineText xs={b.inline} color={t.text} />
            </Text>
          </Pressable>
        );
      case 'quote':
        return (
          <View key={b.line} style={[styles.quote, { borderLeftColor: t.border }]}>
            <Text style={[body, { color: t.textSecondary, fontStyle: 'italic' }]}>
              <InlineText xs={b.inline} color={t.textSecondary} />
            </Text>
          </View>
        );
      case 'code':
        return (
          <View key={b.line} style={[styles.code, { backgroundColor: t.surfaceAlt, borderColor: t.border }]}>
            <Text selectable style={{ fontFamily: MONO, color: t.text, fontSize: font.small, lineHeight: 19 }}>
              {b.text}
            </Text>
          </View>
        );
      case 'rule':
        return <View key={b.line} style={[styles.rule, { backgroundColor: t.border }]} />;
    }
  };

  return <View style={styles.root}>{blocks.map(render)}</View>;
}

const styles = StyleSheet.create({
  root: { gap: space.sm },
  item: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  marker: { minWidth: 18, textAlign: 'right' },
  quote: { borderLeftWidth: 3, paddingLeft: space.md },
  code: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.sm, padding: space.md },
  rule: { height: StyleSheet.hairlineWidth, marginVertical: space.sm },
});
