import { jobFormSchema } from "./validation";

/** The job form as posted, validated. Shared by the form itself, the job actions and the template actions. */
export function parseJobFormData(formData: FormData) {
  return jobFormSchema.safeParse({
    title: formData.get("title"),
    slug: formData.get("slug"),
    department: formData.get("department"),
    location: formData.get("location"),
    employmentType: formData.get("employmentType"),
    workplaceType: formData.get("workplaceType"),
    experienceLevel: formData.get("experienceLevel"),
    education: formData.get("education"),
    evaluationMode: formData.get("evaluationMode"),
    keywordsJson: formData.get("keywordsJson"),
    description: formData.get("description"),
    contentSectionsJson: formData.get("contentSectionsJson"),
    salaryMin: formData.get("salaryMin"),
    salaryMax: formData.get("salaryMax"),
    currency: formData.get("currency"),
    salaryPeriod: formData.get("salaryPeriod"),
    officeAddress: formData.get("officeAddress"),
    jobLocationCountry: formData.get("jobLocationCountry"),
    jobLocationRegion: formData.get("jobLocationRegion"),
    remoteEligibleCountries: formData.get("remoteEligibleCountries"),
    validThrough: formData.get("validThrough"),
    officePhotosJson: formData.get("officePhotosJson"),
    applicationPhoneVisibility: formData.get("applicationPhoneVisibility"),
    applicationAddressVisibility: formData.get("applicationAddressVisibility"),
    applicationPhotoVisibility: formData.get("applicationPhotoVisibility"),
    applicationHeadlineVisibility: formData.get(
      "applicationHeadlineVisibility",
    ),
    applicationResumeVisibility: formData.get("applicationResumeVisibility"),
    applicationLinkedinVisibility: formData.get(
      "applicationLinkedinVisibility",
    ),
    applicationGithubVisibility: formData.get("applicationGithubVisibility"),
    applicationWebsiteVisibility: formData.get("applicationWebsiteVisibility"),
    applicationEducationVisibility: formData.get(
      "applicationEducationVisibility",
    ),
    applicationExperienceVisibility: formData.get(
      "applicationExperienceVisibility",
    ),
    applicationCoverLetterVisibility: formData.get(
      "applicationCoverLetterVisibility",
    ),
    applicationQuestionsJson: formData.get("applicationQuestionsJson"),
    applicationComplianceJson: formData.get("applicationComplianceJson"),
    openings: formData.get("openings"),
    includeInJobFeeds: formData.get("includeInJobFeeds"),
  });
}
