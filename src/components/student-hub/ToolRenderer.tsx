"use client";

import React from "react";
import CutOffPredictorTool from "./CutOffPredictorTool";
import {
  ExpertSalaryCalculatorTool,
  ExpertMarksCalculatorTool,
  ExpertAgeEligibilityTool,
  ExpertPyqTrendAnalyzerTool,
} from "./ExpertTools";
import { OmrSheetTool } from "./PracticeAndBattleTools";

export default function ToolRenderer({ slug }: { slug: string }) {
  switch (slug) {
    case "cut-off-predictor":
      return <CutOffPredictorTool />;
    case "salary-calculator":
      return <ExpertSalaryCalculatorTool />;
    case "exam-marks-calculator":
      return <ExpertMarksCalculatorTool />;
    case "age-eligibility-calculator":
      return <ExpertAgeEligibilityTool />;
    case "pyq-trend-analyzer":
      return <ExpertPyqTrendAnalyzerTool />;
    case "omr-sheet-generator-checker":
      return <OmrSheetTool />;
    default:
      return <CutOffPredictorTool />;
  }
}
