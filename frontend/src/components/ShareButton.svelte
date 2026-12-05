<script lang="ts">
  import Icon from './Icon.svelte';

  let {
    url,
    code,
    class: className = 'btn btn-secondary',
  }: { url: string; code: string; class?: string } = $props();

  let copied = $state(false);
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  async function copy(): Promise<boolean> {
    try {
      await navigator.clipboard.writeText(url);
      return true;
    } catch {
      // Old/insecure contexts: fall back to a hidden textarea.
      try {
        const ta = document.createElement('textarea');
        ta.value = url;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        ta.remove();
        return ok;
      } catch {
        return false;
      }
    }
  }

  async function onclick() {
    if (canShare) {
      try {
        await navigator.share({
          title: 'Drink Drank Horse',
          text: `Join my Drink Drank Horse game — room ${code} 🐎🍺`,
          url,
        });
        return;
      } catch (err) {
        if ((err as DOMException)?.name === 'AbortError') return; // user closed the sheet
      }
    }
    if (await copy()) {
      copied = true;
      setTimeout(() => (copied = false), 1800);
    } else {
      window.prompt('Copy this invite link:', url);
    }
  }
</script>

<button type="button" class={className} {onclick}>
  {#if copied}
    <Icon name="check" size={18} /> Link copied
  {:else if canShare}
    <Icon name="share" size={18} /> Invite friends
  {:else}
    <Icon name="copy" size={18} /> Copy invite link
  {/if}
</button>
