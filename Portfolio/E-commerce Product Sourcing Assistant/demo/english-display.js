// Presentation-only text translation for the portfolio recording. No extension logic changes.
(() => {
  const host = document.querySelector('#crawlHubPanelHost');
  const root = host?.shadowRoot;
  if (!root) return;
  const phrases = new Map([
    ['CrawlHub 页面分析','CrawlHub Page Inspector'],
    ['数据仅在本地处理，不记录响应内容。','Data is processed locally in your browser.'],
    ['页面分析','Page Analysis'],['数据采集','Data Collection'],
    ['商品绑定','Product Matching'],['商品采集','Product Details'],
    ['手动采样状态：','Manual selection status:'],['待机','Idle'],
    ['手动采样：','Manual selections:'],['· 自动采样：','· Auto samples:'],
    ['手动选择的字段：暂无','Selected fields: none'],
    ['一键自动采样当前页','Auto-sample this page'],
    ['开始手动采样','Start manual selection'],
    ['监听后续网络请求','Observe future network requests'],
    ['分析并下载 analysis.json','Analyze & download report'],
    ['设置默认导出目录','Set export folder'],['重新连接页面','Reconnect page'],
    ['最小化','Minimize'],['关闭','Close'],
    ['暂停手动采样','Pause manual selection'],['恢复手动采样','Resume manual selection'],
    ['取消手动采样','Cancel manual selection'],['完成手动采样','Finish manual selection'],
    ['暂停采样','Pause selection'],['元素采样中','Selecting elements'],
    ['采样中：可点击页面元素；需要移动页面时点击“暂停采样”。','Selection active: click page elements; pause to scroll.'],
    ['CrawlHub：采样中，点击多个页面元素；可暂停后滚动页面','CrawlHub: select page elements; pause to scroll.'],
    ['手动采样已完成，点击“分析并下载”可与页面分析一起导出。','Selection complete. Analyze and download the combined report.'],
    ['分析完成，analysis.json 已下载','Analysis complete. Report downloaded.'],
    ['当前页面已自动采样','This page has been auto-sampled'],
    ['已自动采样','Auto-sampled'],['字段','fields']
  ]);
  const translate = () => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      const raw = node.nodeValue;
      const trimmed = raw.trim();
      if (phrases.has(trimmed)) node.nodeValue = raw.replace(trimmed, phrases.get(trimmed));
      else if (/^已自动识别 \d+ 个交互项/.test(trimmed))
        node.nodeValue = raw.replace(trimmed, trimmed.replace(/^已自动识别 (\d+) 个交互项，整理为 (\d+) 组；点击“分析并下载”合并导出。$/, 'Found $1 interactive elements in $2 groups. Choose Analyze & download report to export.'));
      else if (/^手动选择的字段：/.test(trimmed))
        node.nodeValue = raw.replace(trimmed, trimmed.replace(/^手动选择的字段：/, 'Selected field types: '));
      else if (/^CrawlHub：已选择 \d+ 个元素/.test(trimmed))
        node.nodeValue = raw.replace(trimmed, trimmed.replace(/^CrawlHub：已选择 (\d+) 个元素，继续点击或完成采样$/, 'CrawlHub: $1 element selected; continue or finish.'));
    }
    for (const el of root.querySelectorAll('[title],[aria-label]')) {
      for (const attr of ['title','aria-label']) {
        const value = el.getAttribute(attr);
        if (phrases.has(value)) el.setAttribute(attr, phrases.get(value));
      }
    }
  };
  new MutationObserver(translate).observe(root,{subtree:true,childList:true,characterData:true});
  translate();
})();
