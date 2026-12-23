// Generated from src/layout.ts in the code-layout project. Do not edit here.
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.LaidOutBlock = void 0;
exports.layout = layout;
class LaidOutBlock {
    constructor(block, settings, parent, leaves, gapBefore) {
        this.children = [];
        this.gaps = []; // may be fewer than the children: see Gap
        // True if one of this block's own gaps broke, other than those that do not
        // count: see GapStyle.indent. Or if a block inside did, with breaksParent.
        this.isBroken = false;
        // True if any gap in this block broke. Covers the blocks inside it only if
        // the root's hasOuterEffects is set.
        this.hasBreak = false;
        // True if one of them was a gap that indents. Only then does the block add
        // its indent, unless the style has alwaysIndent.
        this.isIndented = false;
        this.hasMultilineGaps = false; // some gap has the rule 'ifMultiline'
        this.indentVersion = 0;
        this.rememberedIndent = 0;
        this.rememberedVersion = -1;
        this.kind = block.kind;
        this.settings = settings;
        this.parent = parent;
        this.root = parent ? parent.root : this;
        this.hasSharedIndent = !parent && Object.values(settings.styles).some(style => style.indentMode === 'shared');
        this.hasOuterEffects = !parent && Object.values(settings.styles).some(style => style.breaksParent ||
            Object.values(style).some(value => value?.break === 'ifMultiline'));
        this.hasOverrides = !parent && Object.values(settings.styles).some(style => style.beforeOverrides);
        this.position = parent ? parent.gaps.length : 0;
        this.depth = parent ? parent.depth + 1 : 0;
        this.forbid = block.breakInside === 'forbid' || (parent?.forbid ?? false);
        this.style = settings.styles[block.kind] ?? {};
        this.indent = parent ? this.style.indent ?? settings.indent : 0;
        this.isIndented = this.style.alwaysIndent ?? false;
        this.leaves = leaves;
        this.firstLeaf = parent && !gapBefore ? leaves.length - 1 : leaves.length;
        const { minSeparators } = this.style;
        this.isBelowMinimum = minSeparators !== undefined &&
            block.children.filter(child => role(child) === 'separator').length < minSeparators;
        if (!block.children.length)
            throw new Error(`Block "${block.kind}" is empty`);
        for (let i = 0; i < block.children.length; i++) {
            const child = block.children[i];
            const gap = i > 0 ? this.addGap(block.children, i) : parent ? gapBefore : this.startGap(child);
            if (isBlock(child)) {
                this.children.push(new LaidOutBlock(child, settings, this, leaves, gap));
                continue;
            }
            this.children.push(child);
            if (gap) {
                gap.text = child.text;
                leaves.push(gap);
            }
            else {
                leaves[leaves.length - 1].text += child.text;
            }
        }
    }
    // True if any newline falls inside this block. A block where this is false
    // is what a line-based printer would call a line, or part of one.
    get isMultiline() {
        return this.gaps.some(gap => gap.broken || gap.next.commentsBefore?.some(c => c.text.includes('\n'))) ||
            this.children.some(c => c instanceof LaidOutBlock ? c.isMultiline : c.text.includes('\n'));
    }
    // The indent for lines that start directly inside this block.
    get innerIndent() {
        const { indentVersion } = this.root;
        if (this.rememberedVersion !== indentVersion) {
            const merged = this.style.indentMode === 'merged' && this.parent?.isIndented;
            this.rememberedIndent = this.outerIndent + (this.isIndented && !merged ? this.indent : 0);
            this.rememberedVersion = indentVersion;
        }
        return this.rememberedIndent;
    }
    // The indent this block starts from; also used for its closing token.
    get outerIndent() {
        let parent = this.parent;
        if (this.style.indentMode === 'shared') {
            while (parent && this.opensOnSameLineAs(parent))
                parent = parent.parent;
        }
        return parent?.innerIndent ?? 0;
    }
    toString() {
        const printer = new Printer(this.settings);
        write(this.leaves, 0, this.settings, printer);
        return printer.output;
    }
    isInside(other) {
        let block = this;
        while (block && block.depth > other.depth)
            block = block.parent;
        return block === other;
    }
    // Whether the line this block ends on goes on to a gap that may break in a
    // block further out.
    hasOuterBreakAfter() {
        let block = this;
        while (block.parent) {
            const { gaps } = block.parent;
            for (let i = block.position; i < gaps.length; i++) {
                if (gaps[i].broken)
                    return false;
                if (canBreak(gaps[i]))
                    return true;
            }
            block = block.parent;
        }
        return false;
    }
    opensOnSameLineAs(ancestor) {
        for (let i = this.firstLeaf; i > ancestor.firstLeaf; i--) {
            if (this.leaves[i].broken)
                return false;
        }
        return true;
    }
    // If one 'group' gap in a block breaks, for any reason, they all do. Returns
    // whether this broke any more gaps.
    breakFollowers() {
        let changed = false;
        if (this.hasMultilineGaps) {
            for (const gap of this.gaps) {
                if (gap.style.break !== 'ifMultiline' || gap.broken || gap.forbidden)
                    continue;
                breakGap(gap);
                changed = true;
            }
        }
        if (!this.isBroken)
            return changed;
        const groupBroke = this.gaps.some(gap => gap.style.break === 'group' &&
            (gap.broken || (gap.followsBreaks && !gap.forbidden)));
        for (const gap of this.gaps) {
            if (gap.broken || gap.forbidden)
                continue;
            if (gap.followsBreaks || (groupBroke && gap.style.break === 'group')) {
                breakGap(gap);
                changed = true;
            }
        }
        return changed;
    }
    startGap(first) {
        return {
            owner: this, index: 0, next: firstToken(first), text: '', role: undefined, afterOpen: false,
            style: commentsOnly, flat: '', forbidden: true, fixed: false,
            followsBreaks: false, broken: false,
        };
    }
    // Returns null if the child joins the text before it. Runs for every token,
    // so it avoids creating anything but the gap itself.
    addGap(siblings, i) {
        const previous = siblings[i - 1];
        const child = siblings[i];
        const previousRole = role(previous);
        const childRole = role(child);
        const style = this.gapStyle(previous, previousRole, child, childRole) ?? unstyled;
        const next = firstToken(child);
        const edges = breaksAfter(previous) | breaksBefore(child);
        const required = (edges & REQUIRE) !== 0;
        const forbidden = this.forbid || (edges & FORBID) !== 0;
        if (required && forbidden) {
            throw new Error(`Break in "${this.kind}" block is both required and forbidden`);
        }
        const rule = style.break;
        const flat = next.spaceBefore === 'require' ? ' ' : style.flat ?? (next.spaceBefore ? ' ' : '');
        const mustBreak = !forbidden && (required || rule === 'always' ||
            (style.preserve === true && (hasNewline(next) || this.newlineAcrossSeparator(siblings, i))));
        const followsBreaks = rule === 'ifBroken' || rule === 'ifMultiline' || !!style.alsoIfBroken ||
            (style.preserve === 'ifBroken' && hasNewline(next));
        // Not 'group': another gap in the block can make it break.
        const canNeverBreak = forbidden || (!followsBreaks &&
            (rule === 'never' || (rule === 'fill' && this.settings.width === Infinity)));
        if (canNeverBreak && !mustBreak && !next.commentsBefore?.length) {
            const isEnd = childRole === 'close' && !this.parent && next.text === '';
            if (!isEnd)
                this.leaves[this.leaves.length - 1].text += flat;
            return null;
        }
        const gap = {
            owner: this,
            index: this.leaves.length,
            next,
            text: '',
            role: childRole,
            afterOpen: previousRole === 'open',
            style,
            flat,
            forbidden,
            fixed: false,
            followsBreaks,
            broken: false,
        };
        gap.fixed = mustBreak || needsNewline(gap) || (!forbidden && hasOwnLineComment(gap));
        if (gap.fixed)
            breakGap(gap);
        if (rule === 'ifMultiline')
            this.hasMultilineGaps = true;
        this.gaps.push(gap);
        return gap;
    }
    gapStyle(previous, previousRole, next, nextRole) {
        const style = this.ownGapStyle(previous, previousRole, next, nextRole);
        if (!this.root.hasOverrides || style?.break === 'always')
            return style;
        for (let node = next; isBlock(node); node = node.children[0]) {
            const inner = this.settings.styles[node.kind];
            if (inner?.beforeOverrides)
                return inner.before;
        }
        return style;
    }
    ownGapStyle(previous, previousRole, next, nextRole) {
        if (nextRole === 'close') {
            if (previousRole !== 'open')
                return this.style.beforeClose;
            if (this.style.empty)
                return this.style.empty;
            const hasComments = !!firstToken(next).commentsBefore?.length;
            return hasComments && this.style.afterOpen?.preserve ? commentsOnly : emptyBlock;
        }
        if (previousRole === 'open')
            return this.style.afterOpen;
        if (nextRole === 'separator')
            return this.separatorStyle(next, 'before');
        if (previousRole === 'separator')
            return this.separatorStyle(previous, 'after');
        const { styles } = this.settings;
        return (isBlock(next) ? styles[next.kind]?.before : undefined) ??
            (isBlock(previous) ? styles[previous.kind]?.after : undefined) ??
            this.style.between;
    }
    separatorStyle(separator, side) {
        const style = this.style.separators?.[separator.kind ?? '']?.[side] ??
            (side === 'before' ? this.style.beforeSeparator : this.style.afterSeparator);
        return style && this.isBelowMinimum ? { ...style, break: 'never' } : style;
    }
    // `a\n&& b` becomes `a &&\nb` if the style only breaks after `&&`. If the
    // other side could break too, a newline there belongs to that side.
    newlineAcrossSeparator(siblings, i) {
        const isBefore = role(siblings[i]) === 'separator';
        const separator = isBefore ? i : i - 1;
        const left = isBefore ? separator : separator - 1; // the gap on the other
        const right = left + 1; //                            side is between these
        if (role(siblings[separator]) !== 'separator' || left < 0 || right >= siblings.length ||
            role(siblings[left]) === 'open' || role(siblings[right]) === 'close') {
            return false;
        }
        const style = this.gapStyle(siblings[left], role(siblings[left]), siblings[right], role(siblings[right]));
        const next = firstToken(siblings[right]);
        return !style?.preserve && !style?.alsoIfBroken && (style?.break ?? 'never') === 'never' &&
            !next.commentsBefore?.length && hasNewline(next);
    }
}
exports.LaidOutBlock = LaidOutBlock;
const unstyled = { break: 'never' };
const emptyBlock = { break: 'never', flat: '' };
const commentsOnly = { ...emptyBlock, preserve: true };
function canBreak(gap) {
    if (gap.broken || gap.forbidden)
        return false;
    const rule = gap.style.break;
    return (rule === 'fill' || rule === 'group') && !isEndOfInput(gap);
}
function breakGap(gap) {
    const { owner } = gap;
    gap.broken = true;
    owner.hasBreak = true;
    if (gap.style.indent !== 'ifIndented' || indents(gap))
        owner.isBroken = true;
    const startsIndent = !owner.isIndented && indents(gap);
    if (startsIndent)
        owner.isIndented = true;
    // With 'shared', an indent also depends on which gaps are broken.
    if (startsIndent || owner.root.hasSharedIndent)
        owner.root.indentVersion++;
}
function indents(gap) {
    const { indent = true } = gap.style;
    return indent === true || (indent === 'ifIndented' && !!gap.next.commentsBefore?.length);
}
function layout(root, settings) {
    const leaves = [];
    const result = new LaidOutBlock(root, settings, null, leaves, null);
    const owners = [];
    for (const gap of leaves)
        if (gap.owner.gaps[0] === gap)
            owners.push(gap.owner);
    for (;;) {
        for (const owner of owners)
            breakTogether(owner);
        fit(leaves, settings);
        // Formatting this output again would preserve these breaks, which can make
        // other breaks unnecessary. Settle that now, so that a second run is a no-op.
        const kept = leaves.filter(gap => gap.broken && !gap.fixed &&
            (gap.style.preserve === true || (gap.style.preserve === 'ifBroken' && !gap.followsBreaks)));
        if (!kept.length)
            return result;
        for (const gap of kept) {
            if (gap.style.preserve === true)
                gap.fixed = true;
            else
                gap.followsBreaks = true;
        }
        // Starting again from the same breaks would give the same result. An
        // 'ifBroken' or 'ifMultiline' gap only follows the others.
        if (leaves.every(gap => gap.fixed || !gap.broken || gap.style.break === 'ifBroken' || gap.style.break === 'ifMultiline')) {
            return result;
        }
        for (const owner of owners) {
            owner.isIndented = owner.style.alwaysIndent ?? false;
            // A block can count as broken without having any gaps: see breaksParent.
            for (let block = owner; block?.hasBreak; block = block.parent) {
                block.isBroken = block.hasBreak = false;
            }
        }
        result.indentVersion++;
        for (const gap of leaves) {
            gap.broken = false;
            if (gap.fixed)
                breakGap(gap);
        }
    }
}
// Breaks gaps until every line fits, or has no gap left that may break.
function fit(leaves, settings) {
    let start = 0;
    for (;;) {
        const fitter = new Fitter(settings);
        write(leaves, start, settings, fitter);
        const choice = fitter.choice;
        if (!choice)
            return;
        const { owner } = choice;
        const { isBroken: wasBroken, hasBreak: hadBreak, isIndented: wasIndented } = owner;
        breakGap(choice);
        // A break can only affect the block that owns it: its indent, and the gaps
        // that break together. Lines before that block are already done, so go back
        // no further than the line it starts on.
        const outermost = !wasBroken || !hadBreak || choice.style.break === 'group' ? breakTogether(owner) : null;
        const changed = outermost ?? (owner.isIndented !== wasIndented ? owner : null);
        start = changed ? changed.firstLeaf : choice.index - 1;
        while (start > 0 && !leaves[start].broken)
            start--;
    }
}
// Breaks the gaps that follow from others in a block having broken, there and
// further out. Returns the outermost block where it broke more, if any.
function breakTogether(owner) {
    if (!owner.hasBreak)
        return null;
    let outermost = owner.breakFollowers() ? owner : null;
    if (!owner.root.hasOuterEffects)
        return outermost;
    for (let block = owner; block.parent; block = block.parent) {
        const { parent } = block;
        const { hasBreak, isBroken } = parent;
        parent.hasBreak = true;
        if (block.isBroken && block.style.breaksParent)
            parent.isBroken = true;
        // If this is not news to the parent, then nor is it to any block further out.
        if (hasBreak && isBroken === parent.isBroken)
            break;
        if (parent.breakFollowers())
            outermost = parent;
    }
    return outermost;
}
class Printer {
    constructor(settings) {
        this.output = '';
        this.done = false;
        this.indent = 0; // still to be written, so that blank lines stay empty
        this.settings = settings;
    }
    newline(indent) {
        if (this.settings.indentBlankLines && this.output)
            this.writeIndent();
        this.output += '\n';
        this.indent = indent;
    }
    text(text) {
        if (!text)
            return;
        this.writeIndent();
        this.output += text;
    }
    writeIndent() {
        if (this.indent === -1)
            return;
        this.output += typeof this.indent === 'string' ? this.indent : this.indentText(this.indent);
        this.indent = -1;
    }
    lineComment(text) { this.text(text); }
    gap() { }
    indentText(columns) {
        const { indent, indentText, baseIndent = '' } = this.settings;
        if (indentText === undefined || !indent)
            return baseIndent + ' '.repeat(columns);
        return baseIndent + indentText.repeat(Math.floor(columns / indent)) + ' '.repeat(columns % indent);
    }
}
// Finds the first line that is too long and picks the next gap to break in it.
class Fitter {
    constructor(settings) {
        this.done = false;
        this.width = 0; // without a trailing end-of-line comment
        this.candidates = [];
        this.isSettled = false; // later gaps on this line cannot change the choice
        this.settings = settings;
        this.newline(0);
    }
    newline(indent) {
        this.end();
        this.width = indent === -1 ? 0 : indentWidth(indent, this.settings);
        this.candidates = [];
        this.shallowest = undefined;
        this.fallback = undefined;
        this.isSettled = false;
    }
    text(text) {
        this.width += text.length;
        // Past the limit, a later gap can only win by belonging to a block further
        // out. Without this check, wrapping one very long line would take time
        // proportional to the square of its length.
        if (this.width > this.settings.width && this.isSettled)
            this.end();
    }
    lineComment() { }
    gap(gap) {
        const { width, breakOrder } = this.settings;
        const chosen = this.shallowest;
        if (gap.style.onlyIfNextFits && !nextFits(gap, width)) {
            this.fallback = this.fallback ?? gap;
            return;
        }
        // Past the limit, breaking an unrelated block would not shorten the part
        // that is too long.
        if (breakOrder === 'outermost' && this.width > width && chosen && !chosen.isInside(gap.owner))
            return;
        this.candidates.push({ gap, column: this.width });
        if (chosen && gap.owner.depth >= chosen.depth)
            return;
        this.shallowest = gap.owner;
        this.isSettled = breakOrder === 'lastFit' || !gap.owner.hasOuterBreakAfter();
    }
    end() {
        const { width, breakOrder } = this.settings;
        if (this.done || this.width <= width)
            return;
        let candidates = this.candidates;
        if (!candidates.length) {
            this.choice = this.fallback;
            this.done = this.choice !== undefined;
            return;
        }
        if (breakOrder === 'outermost') {
            let depth = Infinity;
            for (const { gap } of candidates)
                depth = Math.min(depth, gap.owner.depth);
            candidates = candidates.filter(c => c.gap.owner.depth === depth);
        }
        this.choice = (candidates.filter(c => c.column <= width).pop() ?? candidates[0]).gap;
        this.done = true;
    }
}
function indentWidth(indent, settings) {
    return typeof indent === 'string' ? indent.length : indent + (settings.baseIndent?.length ?? 0);
}
// Whether the child after the gap would fit on one line if the gap broke, along
// with anything that has to stay on the line with it, such as `;`.
function nextFits(gap, width) {
    const { owner, index } = gap;
    const { leaves } = owner;
    const wasIndented = owner.isIndented;
    if (indents(gap))
        owner.isIndented = true;
    owner.root.indentVersion++;
    let column = indentWidth(lineIndent(gap), owner.settings);
    owner.isIndented = wasIndented;
    owner.root.indentVersion++;
    for (let i = index; i < leaves.length && column <= width; i++) {
        const { next, text, flat, broken } = leaves[i];
        if (i > index) {
            const isInside = leaves[i].owner.depth > owner.depth;
            if (broken)
                return !isInside;
            if (!isInside && canBreak(leaves[i]))
                return true;
            column += flat.length;
        }
        for (const comment of next.commentsBefore ?? [])
            if (!comment.toEndOfLine)
                column += comment.text.length + 1;
        if (text.includes('\n'))
            return false;
        column += text.length;
    }
    return column <= width;
}
function lineIndent(gap) {
    if (gap.next.sourceIndent !== undefined)
        return gap.next.sourceIndent;
    return gap.role === 'close' || gap.style.indent === false ? gap.owner.outerIndent : gap.owner.innerIndent;
}
// Writes out the text and the gaps, from the given leaf on.
function write(leaves, start, settings, sink) {
    const blankLine = (gap) => sink.newline(settings.indentBlankLines ? gap.owner.innerIndent : 0);
    function append(text, indent = -1) {
        if (!text.includes('\n'))
            return sink.text(text);
        text.split('\n').forEach((part, i) => {
            if (i > 0)
                sink.newline(indent);
            sink.text(part);
        });
    }
    for (let index = start; index < leaves.length && !sink.done; index++) {
        const gap = leaves[index];
        const { next, owner } = gap;
        const isCandidate = canBreak(gap);
        const comments = next.commentsBefore;
        if (!comments?.length) { // the usual case, kept fast
            if (gap.broken) {
                const { preserve, blankLines = 0 } = gap.style;
                const preserved = preserve ? Math.min((next.newlinesBefore ?? 0) - 1, settings.maxBlankLines) : 0;
                for (let n = Math.max(preserved, blankLines); n > 0; n--)
                    blankLine(gap);
                sink.newline(lineIndent(gap));
            }
            else {
                if (isCandidate)
                    sink.gap(gap);
                if (index > 0)
                    sink.text(spacing(gap, 0, 0));
            }
            append(gap.text);
            continue;
        }
        const pieces = [...comments, next];
        const last = pieces.length - 1;
        const breaks = newlinePositions(gap);
        pieces.forEach((piece, i) => {
            const isToken = i === last;
            const indent = isToken ? lineIndent(gap) : piece.sourceIndent ?? owner.innerIndent;
            if (isCandidate && i === optionalPosition(gap))
                sink.gap(gap);
            if (breaks.includes(i)) {
                const preserved = gap.style.preserve ? Math.min((piece.newlinesBefore ?? 0) - 1, settings.maxBlankLines) : 0;
                const blankLines = i === breaks[0] ? Math.max(preserved, gap.style.blankLines ?? 0) : preserved;
                for (let n = 0; n < blankLines; n++)
                    blankLine(gap);
                sink.newline(indent);
            }
            else if (index > 0 || i > 0) {
                sink.text(spacing(gap, i, last));
            }
            const comment = isToken ? undefined : piece;
            if (comment?.toEndOfLine)
                sink.lineComment(comment.text);
            else
                append(isToken ? gap.text : piece.text, comment?.alignLines ? indent : -1);
        });
    }
    sink.end?.();
}
function spacing(gap, i, last) {
    if (i === last && isEndOfInput(gap))
        return '';
    if (last === 0)
        return gap.flat;
    if (i === 0) {
        const { toEndOfLine, spaceBefore } = gap.next.commentsBefore[0];
        return gap.afterOpen && !toEndOfLine && !spaceBefore ? gap.flat : ' ';
    }
    if (i === last && gap.role)
        return gap.flat;
    return ' ';
}
// Which pieces of a gap (its comments, then its token) start a new line.
function newlinePositions(gap) {
    const comments = gap.next.commentsBefore ?? [];
    const last = comments.length;
    const positions = [];
    for (let i = 0; i <= last; i++) {
        const afterLineComment = i > 0 && comments[i - 1].toEndOfLine && !(i === last && isEndOfInput(gap));
        const newlines = (i === last ? gap.next : comments[i]).newlinesBefore ?? 0;
        let kept = false;
        if (gap.index === 0)
            kept = i > 0 && newlines > 0 && !(i === last && isEndOfInput(gap));
        else if (i < last)
            kept = hasOwnLine(gap, i) && !gap.forbidden;
        else
            kept = last > 0 && newlines > 0 && gap.broken && !gap.forbidden;
        if (afterLineComment || kept)
            positions.push(i);
    }
    if (gap.broken && !positions.length)
        positions.push(optionalPosition(gap));
    return positions;
}
// In `/* c */ b` the comment belongs to `b`, even at the start of a line. It has
// its own line only if a newline follows it, or it is on a new line after
// another comment.
function hasOwnLine(gap, i) {
    const comments = gap.next.commentsBefore ?? [];
    if (!comments[i].newlinesBefore)
        return false;
    return i > 0 || isEndOfInput(gap) || comments.slice(i).some(c => c.toEndOfLine) ||
        [...comments.slice(i + 1), gap.next].some(piece => piece.newlinesBefore);
}
// Where a newline goes if nothing in the source decides it. A comment stays
// with whatever it was next to, but never moves away from the item it follows
// to join a separator or closing token.
function optionalPosition(gap) {
    const last = gap.next.commentsBefore?.length ?? 0;
    return gap.next.newlinesBefore || gap.role ? last : 0;
}
// Beats 'forbid': without the newline, the comment would swallow the code.
function needsNewline(gap) {
    const comments = gap.next.commentsBefore;
    if (!comments?.length)
        return false;
    return comments.some((c, i) => c.toEndOfLine && !(i === comments.length - 1 && isEndOfInput(gap)));
}
// Adapters can end the input with an empty closing token to hold comments.
function isEndOfInput(gap) {
    return (gap.role === 'close' || gap.index === 0) && !gap.owner.parent && gap.next.text === '';
}
function hasOwnLineComment(gap) {
    return gap.next.commentsBefore?.some((_, i) => hasOwnLine(gap, i)) ?? false;
}
function isBlock(node) {
    return node.children !== undefined;
}
function role(node) {
    return node.role;
}
function hasNewline(token) {
    return !!token.newlinesBefore || (token.commentsBefore?.some(comment => comment.newlinesBefore) ?? false);
}
function firstToken(node) {
    while (isBlock(node))
        node = node.children[0];
    return node;
}
// What the node, and anything at that edge of it, says about breaking there.
const REQUIRE = 1;
const FORBID = 2;
function breaksBefore(node) {
    let found = 0;
    for (;;) {
        found |= toFlag(node.breakBefore);
        if (!isBlock(node))
            return found;
        node = node.children[0];
    }
}
function breaksAfter(node) {
    let found = 0;
    for (;;) {
        found |= toFlag(node.breakAfter);
        if (!isBlock(node))
            return found;
        node = node.children[node.children.length - 1];
    }
}
function toFlag(allowed) {
    return allowed === 'require' ? REQUIRE : allowed === 'forbid' ? FORBID : 0;
}
