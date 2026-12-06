// 反哺 a：按主题从知乎「问题推荐」接口找适合回答的问题（走缓存，重复跑不花额度）
// 用法：node insight/questions.mjs 主题1 主题2 ...
import { questionRecommendations } from './zhihu.mjs';
import { cached } from './cache.mjs';
for (const q of process.argv.slice(2)) {
  try {
    const c = await cached('question_recommendations', { q, count: 10 }, () => questionRecommendations(q, { count: 10 }));
    console.log(`\n■「${q}」${c.data.length} 条${c.fromCache ? '（缓存）' : ''}`);
    c.data.forEach((x, i) => console.log(`  ${i} ${x.title}  ${x.url}`));
  } catch (e) { console.log(`\n■「${q}」失败：${e.message}`); }
}
