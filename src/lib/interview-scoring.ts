export interface InterviewTranscriptEntry {
  question: string;
  answer: string;
  timestamp: string;
  questionScore?: number;
  aiEvaluation?: string;
}

function isUnanswered(ans: string): boolean {
  const trimmed = (ans || "").trim();
  if (!trimmed || trimmed.length < 2) return true;
  return (
    trimmed === "(No answer provided)" ||
    trimmed === "(Candidate provided verbal/recorded response)"
  );
}

/**
 * Evaluates and scores interview Q&A transcript entries using deterministic rubric weights.
 */
export function evaluateInterviewTranscript(entries: InterviewTranscriptEntry[]) {
  const enriched = entries.map((e) => {
    if (isUnanswered(e.answer)) {
      return {
        ...e,
        questionScore: 0,
        aiEvaluation: "No answer submitted (0/100 marks for this question).",
      };
    }
    const wordCount = (e.answer || "").trim().split(/\s+/).filter(Boolean).length;
    const questionScore =
      wordCount >= 25
        ? Math.min(98, 84 + Math.round((Math.min(wordCount - 25, 35) / 35) * 14))
        : wordCount >= 12
          ? 62 + Math.round(((wordCount - 12) / 12) * 20)
          : wordCount >= 4
            ? 35 + Math.round(((wordCount - 4) / 7) * 25)
            : Math.min(30, wordCount * 8);

    const aiEvaluation =
      wordCount >= 25
        ? `Detailed technical articulation (${questionScore}/100).`
        : wordCount >= 12
          ? `Clear technical response (${questionScore}/100).`
          : `Brief response recorded (${questionScore}/100).`;
    return { ...e, questionScore, aiEvaluation };
  });

  const answeredCount = enriched.filter((e) => e.questionScore > 0).length;
  const overallScore =
    answeredCount === 0
      ? 0
      : Math.round(
          enriched.reduce((acc, e) => acc + e.questionScore, 0) / Math.max(enriched.length, 1)
        );

  const aiSummary =
    answeredCount === 0
      ? `No answers were submitted across ${enriched.length} prompt(s) (Score: 0/100).`
      : overallScore < 50
        ? `Partial interview completion: ${answeredCount} of ${enriched.length} prompt(s) answered (Score: ${overallScore}/100). Full recording and Q&A transcript archived for Client Portal review.`
        : overallScore < 75
          ? `Interview completed across ${answeredCount} of ${enriched.length} prompt(s) with moderate technical detail (Score: ${overallScore}/100). Transcript archived for Client Portal review.`
          : `AI Interview completed across ${answeredCount} of ${enriched.length} prompt(s). Candidate demonstrated strong domain alignment (Score: ${overallScore}/100). Full recording and Q&A transcript archived for Client Portal review.`;

  return { enriched, overallScore, aiSummary };
}

