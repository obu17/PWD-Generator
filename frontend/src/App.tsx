import { useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  FileImage,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import "./App.css";

const MAX_IMAGES = 7;
const API_URL = "http://127.0.0.1:8000";

type ClassificationImage = {
  image_number: number;
  category: string;
  confidence: number;
  reason: string;
  visible_text: string[];
  useful_information: string[];
};

type ClassificationResult = {
  images: ClassificationImage[];
  summary: {
    product_images: number[];
    reference_image: number | null;
    information_images: number[];
  };
};

function App() {
  const [files, setFiles] = useState<File[]>([]);
  const [isDragging, setIsDragging] = useState(false);

  const [isProcessing, setIsProcessing] = useState(false);
  const [processingMessage, setProcessingMessage] = useState("");
  const [processingError, setProcessingError] = useState("");

  const [jobId, setJobId] = useState<string | null>(null);
  const [classification, setClassification] =
    useState<ClassificationResult | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);

  const addFiles = (selectedFiles: FileList | null) => {
    if (!selectedFiles) return;

    setProcessingMessage("");
    setProcessingError("");
    setClassification(null);
    setJobId(null);

    const imageFiles = Array.from(selectedFiles).filter((file) =>
      file.type.startsWith("image/")
    );

    setFiles((current) => {
      const combined = [...current, ...imageFiles];

      const uniqueFiles = combined.filter(
        (file, index, array) =>
          array.findIndex(
            (item) =>
              item.name === file.name &&
              item.size === file.size &&
              item.lastModified === file.lastModified
          ) === index
      );

      return uniqueFiles.slice(0, MAX_IMAGES);
    });
  };

  const removeFile = (indexToRemove: number) => {
    setFiles((current) =>
      current.filter((_, index) => index !== indexToRemove)
    );

    setProcessingMessage("");
    setProcessingError("");
    setClassification(null);
    setJobId(null);
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    addFiles(event.dataTransfer.files);
  };

  const handleDragOver = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleBrowse = () => {
    inputRef.current?.click();
  };

  const handleProcess = async () => {
    if (files.length !== MAX_IMAGES || isProcessing) {
      return;
    }

    setIsProcessing(true);
    setProcessingMessage("Uploading 7 images...");
    setProcessingError("");
    setClassification(null);
    setJobId(null);

    try {
      // --------------------------------------------------
      // STEP 1: Upload the seven images
      // --------------------------------------------------

      const formData = new FormData();

      files.forEach((file) => {
        formData.append("files", file);
      });

      const uploadResponse = await fetch(
        `${API_URL}/api/upload`,
        {
          method: "POST",
          body: formData,
        }
      );

      let uploadData: {
        status?: string;
        message?: string;
        job_id?: string;
        detail?: string;
      };

      try {
        uploadData = await uploadResponse.json();
      } catch {
        throw new Error(
          "The upload server returned an invalid response."
        );
      }

      if (!uploadResponse.ok) {
        throw new Error(
          uploadData.detail || "Image upload failed."
        );
      }

      if (!uploadData.job_id) {
        throw new Error(
          "The server uploaded the images but did not return a job ID."
        );
      }

      const currentJobId = uploadData.job_id;

      setJobId(currentJobId);

      setProcessingMessage(
        "Images uploaded. Analyzing images with AI..."
      );

      // --------------------------------------------------
      // STEP 2: Send this exact job to Gemini
      // --------------------------------------------------

      const classifyResponse = await fetch(
        `${API_URL}/api/classify/${currentJobId}`,
        {
          method: "POST",
        }
      );

      let classifyData: {
        status?: string;
        job_id?: string;
        classification?: ClassificationResult;
        detail?: string;
      };

      try {
        classifyData = await classifyResponse.json();
      } catch {
        throw new Error(
          "The classification server returned an invalid response."
        );
      }

      if (!classifyResponse.ok) {
        throw new Error(
          classifyData.detail ||
          "AI classification failed."
        );
      }

      if (!classifyData.classification) {
        throw new Error(
          "The AI server returned no classification result."
        );
      }

      setClassification(classifyData.classification);

      setProcessingMessage(
        "AI classification completed successfully."
      );
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Something went wrong while processing the images.";

      setProcessingMessage("");
      setProcessingError(message);
    } finally {
      setIsProcessing(false);
    }
  };

  const canProcess = files.length === MAX_IMAGES;

  const getCategoryLabel = (category: string) => {
    switch (category.toUpperCase()) {
      case "PRODUCT":
        return "Product";

      case "REFERENCE":
        return "Reference";

      case "INFORMATION":
        return "Information";

      default:
        return category;
    }
  };

  const getCategoryClass = (category: string) => {
    switch (category.toUpperCase()) {
      case "PRODUCT":
        return "category-product";

      case "REFERENCE":
        return "category-reference";

      case "INFORMATION":
        return "category-information";

      default:
        return "";
    }
  };

  return (
    <div className="app">
      {/* =================================================
          HEADER
      ================================================= */}

      <header className="topbar">
        <div className="brand">
          <div className="brand-mark">
            <Sparkles size={19} />
          </div>

          <div>
            <h1>Product PDF Generator</h1>
            <p>Internal production workspace</p>
          </div>
        </div>

        <div className="employee-badge">
          <span className="status-dot" />
          Employee
        </div>
      </header>

      {/* =================================================
          MAIN CONTENT
      ================================================= */}

      <main className="main-content">
        <section className="intro">
          <span className="eyebrow">
            PRODUCT DOCUMENTATION
          </span>

          <h2>
            Turn product images into a
            <span> finished PDF.</span>
          </h2>

          <p>
            Upload your product, reference, and information
            images together. The system will organize,
            analyze, and process them for you.
          </p>
        </section>

        {/* =================================================
            UPLOAD AREA
        ================================================= */}

        <section
          className={`upload-card ${isDragging ? "dragging" : ""
            }`}
          onDrop={handleDrop}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onClick={handleBrowse}
        >
          <input
            ref={inputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            hidden
            onChange={(event) => {
              addFiles(event.target.files);
              event.target.value = "";
            }}
          />

          <div className="upload-icon">
            <Upload size={28} />
          </div>

          <h3>Drop all your images here</h3>

          <p>
            Drag and drop your images into this area, or
            click to browse your computer.
          </p>

          <button
            type="button"
            className="browse-button"
            onClick={(event) => {
              event.stopPropagation();
              handleBrowse();
            }}
          >
            <FileImage size={18} />
            Choose Images
          </button>

          <div className="upload-hint">
            Upload exactly 7 images • JPG, PNG, WEBP
          </div>
        </section>

        {/* =================================================
            UPLOADED IMAGES
        ================================================= */}

        <section className="upload-status">
          <div className="status-header">
            <div>
              <h3>Uploaded Images</h3>

              <p>
                Upload 4 product images, 1 reference image,
                and 2 information images.
              </p>
            </div>

            <div
              className={`image-count ${canProcess ? "complete" : ""
                }`}
            >
              {files.length} / {MAX_IMAGES}
            </div>
          </div>

          {files.length === 0 ? (
            <div className="empty-state">
              Your uploaded images will appear here.
            </div>
          ) : (
            <div className="image-grid">
              {files.map((file, index) => (
                <div
                  className="image-preview"
                  key={`${file.name}-${index}`}
                >
                  <img
                    src={URL.createObjectURL(file)}
                    alt={`Uploaded ${index + 1}`}
                  />

                  <div className="image-number">
                    {index + 1}
                  </div>

                  <button
                    type="button"
                    className="remove-button"
                    onClick={(event) => {
                      event.stopPropagation();
                      removeFile(index);
                    }}
                    aria-label={`Remove ${file.name}`}
                  >
                    <X size={15} />
                  </button>

                  <div className="image-name">
                    {file.name}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* =================================================
              READY MESSAGE
          ================================================= */}

          {canProcess &&
            !processingError &&
            !classification && (
              <div className="ready-message">
                <CheckCircle2 size={18} />
                All 7 images are ready for AI processing.
              </div>
            )}

          {/* =================================================
              PROCESSING MESSAGE
          ================================================= */}

          {processingMessage && (
            <div className="processing-message">
              <CheckCircle2 size={18} />
              {processingMessage}
            </div>
          )}

          {/* =================================================
              ERROR
          ================================================= */}

          {processingError && (
            <div className="error-message">
              <AlertCircle size={18} />

              <span>{processingError}</span>
            </div>
          )}

          {/* =================================================
              JOB ID
          ================================================= */}

          {jobId && (
            <div className="job-information">
              <strong>Processing Job:</strong>{" "}
              {jobId}
            </div>
          )}

          {/* =================================================
              PROCESS BUTTON
          ================================================= */}

          <button
            type="button"
            className="process-button"
            disabled={!canProcess || isProcessing}
            onClick={handleProcess}
          >
            <Sparkles size={18} />

            {isProcessing
              ? "Analyzing Images..."
              : "Start Processing"}
          </button>
        </section>

        {/* =================================================
            AI CLASSIFICATION RESULTS
        ================================================= */}

        {classification && (
          <section className="classification-card">
            <div className="classification-header">
              <div>
                <span className="eyebrow">
                  AI ANALYSIS COMPLETE
                </span>

                <h3>Image Classification</h3>

                <p>
                  Gemini has analyzed the seven uploaded
                  images and identified their likely roles.
                </p>
              </div>

              <div className="classification-success">
                <CheckCircle2 size={20} />
                Complete
              </div>
            </div>

            {/* ---------------------------------------------
                IMAGE CLASSIFICATION GRID
            --------------------------------------------- */}

            <div className="classification-grid">
              {classification.images.map((image) => (
                <div
                  className="classification-item"
                  key={image.image_number}
                >
                  <div className="classification-number">
                    Image {image.image_number}
                  </div>

                  <div
                    className={`category-badge ${getCategoryClass(
                      image.category
                    )}`}
                  >
                    {getCategoryLabel(image.category)}
                  </div>

                  <div className="confidence">
                    Confidence:{" "}
                    {Math.round(
                      image.confidence * 100
                    )}
                    %
                  </div>

                  <p className="classification-reason">
                    {image.reason}
                  </p>

                  {image.visible_text?.length > 0 && (
                    <div className="result-section">
                      <strong>Visible text</strong>

                      <ul>
                        {image.visible_text.map(
                          (text, index) => (
                            <li key={index}>{text}</li>
                          )
                        )}
                      </ul>
                    </div>
                  )}

                  {image.useful_information?.length >
                    0 && (
                      <div className="result-section">
                        <strong>
                          Useful information
                        </strong>

                        <ul>
                          {image.useful_information.map(
                            (info, index) => (
                              <li key={index}>
                                {info}
                              </li>
                            )
                          )}
                        </ul>
                      </div>
                    )}
                </div>
              ))}
            </div>

            {/* ---------------------------------------------
                CLASSIFICATION SUMMARY
            --------------------------------------------- */}

            <div className="classification-summary">
              <div>
                <span>Product Images</span>
                <strong>
                  {classification.summary
                    .product_images.length}
                </strong>
              </div>

              <div>
                <span>Reference Image</span>
                <strong>
                  {classification.summary
                    .reference_image !== null
                    ? `Image ${classification.summary.reference_image}`
                    : "Not identified"}
                </strong>
              </div>

              <div>
                <span>Information Images</span>
                <strong>
                  {classification.summary
                    .information_images.length}
                </strong>
              </div>
            </div>

            {/* ---------------------------------------------
                NEXT STEP PLACEHOLDER
            --------------------------------------------- */}

            <div className="next-step-message">
              <Sparkles size={18} />

              <div>
                <strong>
                  Next: Information Extraction
                </strong>

                <p>
                  The next stage will extract structured
                  product data from the two information
                  images and prepare it for the PDF form.
                </p>
              </div>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}

export default App;