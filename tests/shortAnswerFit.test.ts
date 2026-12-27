import { expect, test } from "vitest";
import { shortAnswerProblem } from "@/utils/shortAnswerFit";

test.each(["10", "6,9", "3,33", "-1,5", "2026", "0,25", "$4{,}9$", " 16 "])("%s tô được lên phiếu", (a) => {
  expect(shortAnswerProblem(a)).toBeNull();
});
test.each(["18000", "16,25", "16290", "78,75", "-0,28", "\\dfrac{4}{9}", "5cm", "", null])("%s không tô được lên phiếu", (a) => {
  expect(shortAnswerProblem(a)).not.toBeNull();
});
