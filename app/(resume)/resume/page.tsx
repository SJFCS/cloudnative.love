import { ResumeExperience } from "@/components/resume/resume-experience";
import resumeArtifact from "../../../.sealed/resume-artifact.json";

export default function ResumePage() {
  return <ResumeExperience artifact={resumeArtifact} />;
}
