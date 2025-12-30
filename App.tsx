import React, { useState, useRef } from 'react';
import { GoogleGenAI } from "@google/genai";
import { 
  Calculator, ShoppingBag, Copy, CheckCheck, Sparkles, Globe, DollarSign, 
  Plus, Trash2, Palette, Ruler, Heart, Star, Tag, Wand2, Upload, Download, 
  RefreshCw, Image as ImageIcon, Type, ChevronDown 
} from 'lucide-react';

// ==========================================
// 1. Types
// ==========================================

export interface ProductDetails {
  id: string;
  name: string;
  originalPrice: number;
  exchangeRate: number; // In Rate mode: Selling Rate. In Fixed Profit mode: Cost Rate.
  profitMargin: number;
  description: string;
  country: Country;
  profitMode: ProfitMode;
  // Specs Data
  sizes?: string;
  colors?: string;
  sanrio?: string;
  chiikawa?: string;
  // Specs Visibility Flags
  hasSize: boolean;
  hasColor: boolean;
  hasSanrio: boolean;
  hasChiikawa: boolean;
}

export interface GeneratedPost {
  content: string;
}

export type Country = 'JP' | 'KR' | 'OTHER';
export type ProfitMode = 'RATE' | 'FIXED';

// ==========================================
// 2. Services (Gemini AI)
// ==========================================

const apiKey = process.env.API_KEY;
if (!apiKey) {
  console.error("API_KEY is missing from environment variables");
}

// Initialize Gemini Client
const ai = new GoogleGenAI({ apiKey: apiKey || 'DUMMY_KEY_FOR_BUILD' });

/**
 * Generates a social media sales post based on a list of products.
 */
export const generateSalesPost = async (products: ProductDetails[], mainTitle: string = ''): Promise<string> => {
  try {
    const isMultiMode = products.length > 1;
    
    // Check if any product has sizes enabled and populated
    const hasAnySize = products.some(p => p.hasSize && p.sizes && p.sizes.trim() !== '');
    
    // Check if any product is marked as Chiikawa
    const hasChiikawa = products.some(p => p.hasChiikawa);

    const productListText = products.map((p, index) => {
      // Calculate final price locally for the prompt to ensure consistency
      let finalPrice = 0;
      if (p.profitMode === 'RATE') {
        finalPrice = Math.ceil(p.originalPrice * p.exchangeRate);
      } else {
        finalPrice = Math.ceil((p.originalPrice * p.exchangeRate) + Number(p.profitMargin));
      }

      // Collect specs string (combine colors, sanrio, chiikawa)
      const specList = [];
      if (p.hasColor && p.colors) specList.push(p.colors);
      if (p.hasSanrio && p.sanrio) specList.push(p.sanrio);
      if (p.hasChiikawa && p.chiikawa) specList.push(p.chiikawa);
      
      const rawSpecs = specList.join(', '); 
      const sizeStr = (p.hasSize && p.sizes) ? p.sizes : "N/A";

      // The letter is derived from the index for prompt reference
      const letter = String.fromCharCode(65 + index);

      return `
      [Item Index: ${index}]
      Code: ${letter}
      Name/Spec: ${p.name}
      Other Details: ${rawSpecs}
      Sizes: ${sizeStr}
      Price: ${finalPrice}
      Description: ${p.description || ""}
      `;
    }).join('\n');

    // Context for prompt
    const globalTitleInfo = isMultiMode ? `Main Title: ${mainTitle}` : "Single Item Mode";

    // Define Footers
    const STANDARD_FOOTER = `
*༶•┈┈┈┈┈┈┈┈┈୨♡୧┈┈┈┈┈┈┈┈┈•༶
✨熱門商品不保單 且按照留言順序給
✨付款&寄送：先收總金額-60元，剩下好賣家貨付
✨默認官方瑕疵，售出不退換
Line官方帳號：https://lin.ee/O5ogF9m
✨私訊要標明自己的群內暱稱&喊單商品
✨喊單按讚後訂單成立，不接受任何理由取消
    `.trim();

    const CHIIKAWA_FOOTER = `
*༶•┈┈┈┈┈┈┈┈┈୨♡୧┈┈┈┈┈┈┈┈┈•༶
✨熱門商品不保單 且按照留言順序給
✨需要負擔240元境內運費，
盡量幫大家湊團跟其他人平分
✨付款&寄送：先收總金額-60元，剩下好賣家貨付
✨默認官方瑕疵，售出不退換
Line官方帳號：https://lin.ee/O5ogF9m
✨私訊要標明自己的群內暱稱&喊單商品
✨喊單按讚後訂單成立，不接受任何理由取消
    `.trim();

    const selectedFooter = hasChiikawa ? CHIIKAWA_FOOTER : STANDARD_FOOTER;

    // Dynamic Size Logic
    let structureFormat = `
      商品：[Main Title or Single Item Name]
      規格：[List of specs]
    `;
    
    if (hasAnySize) {
      structureFormat += `  尺寸：[List of sizes]\n`;
    }
    
    structureFormat += `  價錢：[List of prices]
      [Merged Description]
    `;

    const sizeRule = hasAnySize 
      ? `3. **尺寸 (Sizes)**: 
         - List all unique sizes found across items.
         - Separated by commas.
         - Example: "XS, S, M, L"`
      : `3. **尺寸 (Sizes)**:
         - DO NOT output the "尺寸" line. Skip it completely.`;


    const prompt = `
      You are a professional purchasing agent bot (代購小幫手). 
      Generate a sales post in Traditional Chinese (Taiwanese usage) based on the input data.

      ${globalTitleInfo}
      
      【INPUT DATA】
      ${productListText}

      【OUTPUT FORMAT RULES】
      You must strictly follow this format. Do not add introductions. Do not add spaces after commas in lists.

      **Format Structure:**
      ${structureFormat}

      **Detailed Rules:**
      1. **商品 (Product Name)**: 
         - If > 1 item, use "${mainTitle}".
         - If 1 item, use the Item Name.

      2. **規格 (Specs)**: 
         - Format: Letter+Name separated by commas. NO spaces after comma. NO spaces between Letter and Name.
         - **Priority**: If items differ by Character (Sanrio, Chiikawa) or Color, strictly use "Letter+CharacterName".
         - Example: "A吉伊,B小八,C烏薩奇"
         - Example: "A大耳狗,B庫洛米"
         - Logic: Combine "Name/Spec" and "Other Details" if needed, but keep it concise.

      ${sizeRule}

      4. **價錢 (Prices)**: 
         - List prices corresponding to the order of specs (A, B, C...).
         - Separated by commas.
         - If all items have the exact same price, ONLY show that price once.
         - Example (Different prices): "560,560,580,1200"
         - Example (Same price): "560"

      5. **Description**:
         - Combine descriptions from all items into a coherent, bulleted list.

      **Ending Footer (Do not modify):**
      ${selectedFooter}

      Generate the post now.
    `;

    const response = await ai.models.generateContent({
      model: 'gemini-3-flash-preview',
      contents: prompt,
    });

    return response.text || "無法生成貼文。";
  } catch (error) {
    console.error("Error generating post:", error);
    throw error;
  }
};

/**
 * Edits a product image using AI based on a text prompt.
 */
export const editProductImage = async (base64Data: string, prompt: string, mimeType: string): Promise<string> => {
  try {
    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash-image',
      contents: {
        parts: [
          {
            inlineData: {
              data: base64Data,
              mimeType: mimeType,
            },
          },
          {
            text: prompt,
          },
        ],
      },
    });

    // Check for image in response
    if (response.candidates && response.candidates[0].content && response.candidates[0].content.parts) {
      for (const part of response.candidates[0].content.parts) {
        if (part.inlineData && part.inlineData.data) {
          const responseMimeType = part.inlineData.mimeType || 'image/png';
          return `data:${responseMimeType};base64,${part.inlineData.data}`;
        }
      }
      
      // Check for text response (e.g. refusal or clarification)
      const textPart = response.candidates[0].content.parts.find(p => p.text);
      if (textPart) {
        throw new Error(`TEXT_RESPONSE: ${textPart.text}`);
      }
    }

    throw new Error("No valid image generated.");
  } catch (error) {
    console.error("Error editing image:", error);
    throw error;
  }
};

// ==========================================
// 3. Components
// ==========================================

// --- Button Component ---
interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline';
  isLoading?: boolean;
}

const Button: React.FC<ButtonProps> = ({ 
  children, 
  variant = 'primary', 
  isLoading = false, 
  className = '', 
  disabled,
  ...props 
}) => {
  const baseStyle = "px-4 py-2 rounded-lg font-medium transition-all duration-200 flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed";
  
  const variants = {
    primary: "bg-indigo-600 text-white hover:bg-indigo-700 shadow-sm",
    secondary: "bg-pink-500 text-white hover:bg-pink-600 shadow-sm",
    outline: "border-2 border-gray-200 text-gray-700 hover:border-indigo-500 hover:text-indigo-600 bg-white"
  };

  return (
    <button 
      className={`${baseStyle} ${variants[variant]} ${className}`}
      disabled={disabled || isLoading}
      {...props}
    >
      {isLoading && (
        <svg className="animate-spin -ml-1 mr-2 h-4 w-4 text-current" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
        </svg>
      )}
      {children}
    </button>
  );
};

// --- Input Component ---
interface InputProps extends React.InputHTMLAttributes<HTMLInputElement | HTMLTextAreaElement> {
  label: React.ReactNode;
  isTextArea?: boolean;
}

const Input: React.FC<InputProps> = ({ label, isTextArea, className = '', ...props }) => {
  const baseClass = "w-full px-3 py-2 bg-white border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all";
  
  return (
    <div className="flex flex-col gap-1 mb-4">
      <label className="text-sm font-semibold text-gray-700 ml-1 flex items-center gap-1">
        {label}
      </label>
      {isTextArea ? (
        <textarea 
          className={`${baseClass} min-h-[100px] resize-y ${className}`}
          {...(props as React.TextareaHTMLAttributes<HTMLTextAreaElement>)}
        />
      ) : (
        <input 
          className={`${baseClass} ${className}`}
          {...(props as React.InputHTMLAttributes<HTMLInputElement>)}
        />
      )}
    </div>
  );
};

// --- ImageEditor Component ---
const ImageEditor: React.FC = () => {
  const [originalImage, setOriginalImage] = useState<string | null>(null);
  const [editedImage, setEditedImage] = useState<string | null>(null);
  const [prompt, setPrompt] = useState<string>('');
  const [isProcessing, setIsProcessing] = useState(false);
  
  // State for label counting
  const [showLabelOptions, setShowLabelOptions] = useState(false);
  const [labelCount, setLabelCount] = useState<number>(4);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setOriginalImage(reader.result as string);
        setEditedImage(null); // Reset edited image when new one is uploaded
      };
      reader.readAsDataURL(file);
    }
  };

  const handleEdit = async () => {
    if (!originalImage || !prompt) return;

    setIsProcessing(true);
    try {
      // Remove data URL prefix for API
      const base64Data = originalImage.split(',')[1];
      const mimeType = originalImage.split(';')[0].split(':')[1];
      
      const result = await editProductImage(base64Data, prompt, mimeType);
      setEditedImage(result);
    } catch (error: any) {
      console.error(error);
      if (error.message?.startsWith("TEXT_RESPONSE:")) {
        alert("AI 未生成圖片，而是回覆了文字說明。請嘗試修改指令，使用明確的動詞（如「加上...」、「繪製...」）。");
      } else {
        alert("編輯圖片失敗，請重試。");
      }
    } finally {
      setIsProcessing(false);
    }
  };

  const handleDownload = () => {
    if (editedImage) {
      const link = document.createElement('a');
      link.href = editedImage;
      link.download = 'edited-product.png';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }
  };

  const QUICK_PROMPTS = [
    { 
      id: 'label_abcd',
      label: '加上 A/B/C/D 標籤', 
      text: '' // Dynamic, handled by updateLabelPrompt
    },
    { 
      id: 'enhance',
      label: '提升質感與亮度', 
      text: 'Enhance the lighting, contrast, and clarity of the product to make it look premium and high-quality.' 
    },
    { 
      id: 'filter',
      label: '柔和網拍濾鏡', 
      text: 'Apply a soft, warm, aesthetic filter suitable for instagram sales posts.' 
    }
  ];

  const updateLabelPrompt = (count: number) => {
    // Generate explicit prompt for N items in alphabetical order
    const letters = Array.from({ length: count }, (_, i) => String.fromCharCode(65 + i)).join(', ');
    const newPrompt = `Draw clear, visible text labels following alphabetical order (${letters}) directly on the image next to exactly ${count} distinct items.`;
    setPrompt(newPrompt);
  };

  const handleQuickPromptClick = (qp: typeof QUICK_PROMPTS[0]) => {
    if (qp.id === 'label_abcd') {
      // Toggle dropdown visibility
      const newShowState = !showLabelOptions;
      setShowLabelOptions(newShowState);
      
      if (newShowState) {
        // Automatically set prompt based on current count when opening
        updateLabelPrompt(labelCount);
      }
    } else {
      setShowLabelOptions(false);
      setPrompt(qp.text);
    }
  };

  const handleCountChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const count = parseInt(e.target.value);
    setLabelCount(count);
    updateLabelPrompt(count);
  };

  return (
    <div className="bg-white rounded-2xl shadow-lg border border-gray-100 overflow-hidden h-full flex flex-col">
      <div className="p-6 border-b border-gray-100 bg-gray-50/50">
        <h2 className="text-xl font-bold text-gray-800 flex items-center gap-2">
          <Wand2 className="w-5 h-5 text-pink-500" />
          AI 圖片工作室
        </h2>
        <p className="text-sm text-gray-500 mt-1">使用 AI 優化您的產品照片</p>
      </div>

      <div className="p-6 flex-1 flex flex-col gap-6 overflow-y-auto">
        {/* Upload Area */}
        {!originalImage ? (
          <div 
            onClick={() => fileInputRef.current?.click()}
            className="flex-1 min-h-[300px] border-2 border-dashed border-gray-300 rounded-xl flex flex-col items-center justify-center cursor-pointer hover:border-indigo-500 hover:bg-indigo-50 transition-colors group"
          >
            <div className="w-16 h-16 bg-gray-100 rounded-full flex items-center justify-center mb-4 group-hover:bg-white group-hover:scale-110 transition-transform">
              <Upload className="w-8 h-8 text-gray-400 group-hover:text-indigo-500" />
            </div>
            <p className="font-medium text-gray-600">點擊上傳產品照片</p>
            <p className="text-sm text-gray-400 mt-1">支援 JPG, PNG 格式</p>
            <input 
              type="file" 
              ref={fileInputRef} 
              className="hidden" 
              accept="image/*" 
              onChange={handleFileChange} 
            />
          </div>
        ) : (
          <div className="flex flex-col gap-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Original */}
              <div className="relative group rounded-xl overflow-hidden border border-gray-200 bg-gray-50 aspect-square flex items-center justify-center">
                <img src={originalImage} alt="Original" className="max-w-full max-h-full object-contain" />
                <div className="absolute top-2 left-2 bg-black/50 text-white text-xs px-2 py-1 rounded backdrop-blur-sm">
                  原圖
                </div>
                <button 
                  onClick={() => setOriginalImage(null)}
                  className="absolute top-2 right-2 p-1 bg-white rounded-full shadow-md hover:bg-red-50 text-red-500 opacity-0 group-hover:opacity-100 transition-opacity"
                >
                  <RefreshCw className="w-4 h-4" />
                </button>
              </div>

              {/* Edited */}
              <div className="relative rounded-xl overflow-hidden border border-gray-200 bg-gray-50 aspect-square flex items-center justify-center">
                 {editedImage ? (
                   <>
                    <img src={editedImage} alt="Edited" className="max-w-full max-h-full object-contain" />
                    <div className="absolute top-2 left-2 bg-pink-500 text-white text-xs px-2 py-1 rounded shadow-sm">
                      AI 修圖
                    </div>
                   </>
                 ) : (
                   <div className="text-center p-4 text-gray-400 flex flex-col items-center">
                      <ImageIcon className="w-12 h-12 mb-2 opacity-20" />
                      {isProcessing ? "正在施展魔法..." : "修圖結果將顯示於此"}
                   </div>
                 )}
              </div>
            </div>
            
            {/* Controls */}
            <div className="bg-gray-50 p-4 rounded-xl border border-gray-200">
               <label className="block text-sm font-semibold text-gray-700 mb-3">
                 您希望 AI 如何修改這張圖片？
               </label>
               
               {/* Quick Prompts */}
               <div className="flex flex-wrap gap-2 mb-3 items-center">
                 {QUICK_PROMPTS.map((qp) => (
                   <button
                     key={qp.id}
                     onClick={() => handleQuickPromptClick(qp)}
                     className={`text-xs px-3 py-1.5 border rounded-full transition-all flex items-center gap-1 shadow-sm active:scale-95 ${
                       (qp.id === 'label_abcd' && showLabelOptions)
                        ? 'bg-indigo-100 border-indigo-500 text-indigo-700 font-medium'
                        : 'bg-white border-gray-200 text-gray-600 hover:border-indigo-400 hover:text-indigo-600 hover:bg-indigo-50'
                     }`}
                   >
                     {qp.id === 'label_abcd' ? <Type className="w-3 h-3" /> : <Sparkles className="w-3 h-3" />}
                     {qp.label}
                   </button>
                 ))}

                 {/* Dropdown for Number of Objects */}
                 {showLabelOptions && (
                    <div className="animate-in fade-in slide-in-from-left-2 duration-300 flex items-center gap-2 bg-indigo-50 px-2 py-1 rounded-lg border border-indigo-100 ml-1">
                      <span className="text-xs text-indigo-700 font-medium">物件數量:</span>
                      <div className="relative">
                        <select 
                          value={labelCount}
                          onChange={handleCountChange}
                          className="appearance-none bg-white border border-indigo-200 text-indigo-700 text-xs rounded pl-2 pr-6 py-0.5 focus:outline-none focus:ring-1 focus:ring-indigo-500 cursor-pointer"
                        >
                          {Array.from({ length: 10 }, (_, i) => i + 1).map(num => (
                            <option key={num} value={num}>{num}</option>
                          ))}
                        </select>
                        <ChevronDown className="w-3 h-3 text-indigo-400 absolute right-1 top-1/2 -translate-y-1/2 pointer-events-none" />
                      </div>
                    </div>
                 )}
               </div>

               <div className="flex gap-2">
                 <input 
                    type="text" 
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                    placeholder='例如：「加入溫暖復古濾鏡」、「移除雜亂背景」'
                    className="flex-1 px-4 py-2 rounded-lg border border-gray-300 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                 />
                 <Button 
                    onClick={handleEdit} 
                    disabled={!prompt.trim() || isProcessing}
                    isLoading={isProcessing}
                    variant="secondary"
                 >
                   <Wand2 className="w-4 h-4" />
                   生成圖片
                 </Button>
               </div>
               
               {editedImage && (
                 <div className="mt-4 flex justify-end">
                   <Button onClick={handleDownload} variant="outline" className="text-sm">
                     <Download className="w-4 h-4" />
                     下載結果
                   </Button>
                 </div>
               )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

// ==========================================
// 4. Main App Component
// ==========================================

// Shortcut Options
const SIZE_OPTIONS = [
  'XS', 'S', 'M', 'L', 'XL', '2XL', '3XL', '4XL',
  '110', '120', '130', '140', '150', '160'
];

const SANRIO_OPTIONS = [
  'Kitty', '酷洛米', '大耳狗', '帕洽狗', '美樂蒂', '漢頓', '布丁狗'
];

const CHIIKAWA_OPTIONS = [
  '吉伊', '小八', '兔兔', '小桃', '栗子', '獅薩', '師傅', '古本'
];

const App: React.FC = () => {
  const [autoInherit, setAutoInherit] = useState(true); // Control flag for inheritance
  const [mainTitle, setMainTitle] = useState(''); // Global title for multi-item posts
  
  // Initialize with one empty product
  const [products, setProducts] = useState<ProductDetails[]>([{
    id: Date.now().toString(),
    name: '',
    originalPrice: 0,
    exchangeRate: 0.28, // Default 
    profitMargin: 200,
    description: '',
    country: 'JP',
    profitMode: 'RATE',
    sizes: '',
    colors: '',
    sanrio: '',
    chiikawa: '',
    hasSize: false,
    hasColor: false,
    hasSanrio: false,
    hasChiikawa: false
  }]);
  
  const [generatedPost, setGeneratedPost] = useState<string>('');
  const [isGeneratingPost, setIsGeneratingPost] = useState(false);
  const [copied, setCopied] = useState(false);

  // Helper to calculate price for a specific product
  const calculatePrice = (p: ProductDetails) => {
    let total = 0;
    if (p.profitMode === 'RATE') {
      // Logic: Original (Foreign) * Selling Rate
      total = Math.ceil(p.originalPrice * p.exchangeRate);
    } else {
      // Logic: (Original (Foreign) * Cost Rate) + Profit
      const costInTwd = p.originalPrice * p.exchangeRate;
      total = Math.ceil(costInTwd + Number(p.profitMargin));
    }
    return total;
  };

  const addProduct = () => {
    // 1. Smart Title Migration
    // If we are moving from 1 product to 2, it's likely the first product's name 
    // is actually the "Series Title", and the user now wants to add variants.
    // We copy the name to Main Title to save typing.
    if (products.length === 1) {
      if (!mainTitle && products[0].name) {
        setMainTitle(products[0].name);
      }
    }

    // 2. Add New Product Directy (Inherit all settings)
    setProducts(prev => {
      const lastItem = prev[prev.length - 1];
      const newId = `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;

      // Default structure (fallback)
      let newProduct: ProductDetails = {
        id: newId,
        name: '',
        originalPrice: 0,
        exchangeRate: 0.28,
        profitMargin: 200,
        description: '',
        country: 'JP',
        profitMode: 'RATE',
        sizes: '',
        colors: '',
        sanrio: '',
        chiikawa: '',
        hasSize: false,
        hasColor: false,
        hasSanrio: false,
        hasChiikawa: false
      };

      // Inheritance logic: Strictly Copy settings from the last item
      if (autoInherit && lastItem) {
        newProduct = {
          ...lastItem, // This copies everything: rates, flags, specs, sizes, colors...
          id: newId,   // Overwrite ID
          name: '',    // Clear name so user can type the new variant
        };
      }

      return [...prev, newProduct];
    });
  };

  const removeProduct = (id: string) => {
    if (products.length > 1) {
      setProducts(prev => {
        const remaining = prev.filter(p => p.id !== id);
        // If dropping back to 1 item, clear main title to avoid confusion
        if (remaining.length === 1) {
          setMainTitle(''); 
        }
        return remaining;
      });
    } else {
      // Reset the single item instead of removing it
      setProducts(prev => [{
        ...prev[0],
        id: Date.now().toString(),
        name: '',
        originalPrice: 0,
        description: '',
        sizes: '',
        colors: '',
        sanrio: '',
        chiikawa: ''
      }]);
      setMainTitle('');
    }
  };

  const updateProduct = (id: string, field: keyof ProductDetails, value: any) => {
    setProducts(prev => prev.map(p => {
      if (p.id !== id) return p;
      return { ...p, [field]: value };
    }));
  };

  const handleShortcutClick = (productId: string, field: keyof ProductDetails, value: string) => {
    setProducts(prev => prev.map(p => {
      if (p.id !== productId) return p;

      const currentStr = String(p[field] || '');
      let parts = currentStr.split(',').map(s => s.trim()).filter(s => s !== '');

      if (parts.includes(value)) {
        parts = parts.filter(part => part !== value);
      } else {
        parts.push(value);
      }

      return { ...p, [field]: parts.join(', ') };
    }));
  };

  const handleCountrySelect = (id: string, c: Country) => {
    setProducts(prev => prev.map(p => {
      if (p.id !== id) return p;
      
      let newRate = p.exchangeRate;
      
      if (p.profitMode === 'RATE') {
        if (c === 'JP') newRate = 0.28;
        if (c === 'KR') newRate = 0.035;
      } else {
        if (c === 'JP') newRate = 0.22;
        if (c === 'KR') newRate = 0.024;
      }

      return { ...p, country: c, exchangeRate: newRate };
    }));
  };

  const handleModeChange = (id: string, mode: ProfitMode) => {
    setProducts(prev => prev.map(p => {
      if (p.id !== id) return p;
      
      let newRate = p.exchangeRate;
      if (mode === 'RATE') {
        if (p.country === 'JP') newRate = 0.28;
        if (p.country === 'KR') newRate = 0.035;
      } else {
        if (p.country === 'JP') newRate = 0.22;
        if (p.country === 'KR') newRate = 0.024;
      }
      
      return { ...p, profitMode: mode, exchangeRate: newRate };
    }));
  };

  const handleGeneratePost = async () => {
    const validProducts = products.filter(p => p.name.trim() !== '');
    
    // Validation
    if (products.length > 1 && !mainTitle.trim()) {
      alert("多樣商品模式下，請輸入最上方的「主商品統一名稱」。");
      return;
    }
    if (validProducts.length === 0) {
      alert("請至少輸入一個商品的名稱/規格。");
      return;
    }

    setIsGeneratingPost(true);
    try {
      const post = await generateSalesPost(validProducts, mainTitle);
      setGeneratedPost(post);
    } catch (error) {
      alert("生成貼文失敗，請檢查網路連線。");
    } finally {
      setIsGeneratingPost(false);
    }
  };

  const copyToClipboard = () => {
    navigator.clipboard.writeText(generatedPost);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  // Specs Configuration for rendering
  const specGroups = [
    { 
      key: 'sizes' as const, 
      boolKey: 'hasSize' as const,
      label: '尺寸', 
      icon: <Ruler className="w-5 h-5" />, 
      placeholder: '點選上方按鈕或自行輸入',
      options: SIZE_OPTIONS
    },
    { 
      key: 'colors' as const, 
      boolKey: 'hasColor' as const,
      label: '顏色', 
      icon: <Palette className="w-5 h-5" />, 
      placeholder: '例如：黑, 白, 灰',
      options: [] // No shortcuts for color as requested
    },
    { 
      key: 'sanrio' as const, 
      boolKey: 'hasSanrio' as const,
      label: '三麗鷗', 
      icon: <Heart className="w-5 h-5" />, 
      placeholder: '點選上方按鈕或自行輸入',
      options: SANRIO_OPTIONS
    },
    { 
      key: 'chiikawa' as const, 
      boolKey: 'hasChiikawa' as const,
      label: '吉伊卡哇', 
      icon: <Star className="w-5 h-5" />, 
      placeholder: '點選上方按鈕或自行輸入',
      options: CHIIKAWA_OPTIONS
    },
  ];

  return (
    <div className="min-h-screen bg-[#FFFAFC] text-gray-800 font-sans">
      {/* Header */}
      <header className="bg-white/80 backdrop-blur-md border-b border-pink-100 sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 h-16 relative flex items-center justify-center">
          <div className="flex items-center gap-2">
            <div className="bg-pink-300 p-2 rounded-lg shadow-sm">
              <ShoppingBag className="w-5 h-5 text-white" />
            </div>
            <h1 className="text-xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-pink-300 to-purple-300 hidden sm:block">
              Yuans_Nebula
            </h1>
            <h1 className="text-xl font-bold text-pink-300 sm:hidden">Yuans_Nebula</h1>
          </div>
          <div className="absolute right-4 text-xs text-gray-400 font-medium">
             v1.3.3
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto p-4 md:p-6">
        
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left Column: Calculator List */}
          <div className="lg:col-span-7 space-y-6">
            <div className="bg-white rounded-2xl shadow-sm border border-pink-100 p-4 flex justify-between items-center mb-4">
               <div className="flex items-center gap-2">
                  <Calculator className="w-5 h-5 text-pink-500" />
                  <h2 className="text-lg font-bold text-gray-800">商品列表 ({products.length})</h2>
               </div>
            </div>

            {/* Main Product Title Input (Only when > 1 item) */}
            {products.length > 1 && (
               <div className="bg-pink-500 rounded-xl shadow-lg border border-pink-400 p-6 relative text-white animate-in fade-in slide-in-from-top-4 duration-500">
                  <div className="flex items-center gap-2 mb-3">
                     <Tag className="w-5 h-5 text-white" />
                     <h3 className="text-lg font-bold">主商品統一名稱</h3>
                  </div>
                  <input 
                    type="text"
                    value={mainTitle}
                    onChange={(e) => setMainTitle(e.target.value)}
                    placeholder="例如：日本限定三麗鷗娃娃全系列"
                    className="w-full px-4 py-3 bg-white/10 border border-white/20 rounded-lg text-white placeholder-pink-100 focus:outline-none focus:ring-2 focus:ring-white/50 backdrop-blur-sm"
                  />
                  <p className="text-xs text-pink-100 mt-2 opacity-80">
                     * 此名稱將作為貼文的主要標題，下方個別項目將自動標示為 A, B, C... 款式
                  </p>
               </div>
            )}

            {products.map((product, index) => {
              const isMultiMode = products.length > 1;
              const letter = String.fromCharCode(65 + index);
              
              // Dynamic Labels
              const badgeText = isMultiMode ? `款式 ${letter}` : "主商品 (A)";
              const badgeColor = isMultiMode ? "bg-pink-100 text-pink-700" : "bg-purple-100 text-purple-700";
              const nameLabel = isMultiMode ? `款式 ${letter} 名稱/規格` : "商品名稱";
              const namePlaceholder = isMultiMode ? "例如：紅色 / 坐姿款" : "例如：Nike Air Force 1";

              return (
                <div key={product.id} className="bg-white rounded-2xl shadow-lg border border-pink-100 p-6 relative animate-in fade-in slide-in-from-bottom-4 duration-500">
                  <div className="flex justify-between items-start mb-4">
                     <span className={`text-xs font-bold px-2 py-1 rounded flex items-center gap-1 ${badgeColor}`}>
                       {isMultiMode ? <Sparkles className="w-3 h-3" /> : <Star className="w-3 h-3" />}
                       {badgeText}
                     </span>
                     <button 
                       onClick={() => removeProduct(product.id)}
                       className="text-gray-400 hover:text-red-500 transition-colors p-1"
                       title="移除商品"
                     >
                       <Trash2 className="w-4 h-4" />
                     </button>
                  </div>

                  <div className="space-y-6">
                    {/* Product Name / Spec Name */}
                    <Input 
                      label={nameLabel}
                      name="name" 
                      placeholder={namePlaceholder}
                      value={product.name} 
                      onChange={(e) => updateProduct(product.id, 'name', e.target.value)} 
                    />

                    {/* Mode & Country Selection */}
                    <div className="bg-[#FFFAFC] p-4 rounded-xl border border-pink-100">
                      
                      {/* Price Mode Row */}
                      <div className="mb-4">
                        <label className="block text-xs font-bold text-gray-500 uppercase tracking-wide mb-2">
                          1. 計價模式
                        </label>
                        <div className="flex gap-2">
                          <button
                            onClick={() => handleModeChange(product.id, 'RATE')}
                            className={`flex-1 flex items-center justify-center gap-1 py-2 px-2 rounded-lg text-sm border transition-all ${
                              product.profitMode === 'RATE'
                                ? 'bg-white border-pink-400 text-pink-600 shadow-sm ring-1 ring-pink-400'
                                : 'bg-white/50 border-transparent text-gray-500 hover:bg-white'
                            }`}
                          >
                            <DollarSign className="w-3 h-3" /> 賺匯差
                          </button>
                          <button
                            onClick={() => handleModeChange(product.id, 'FIXED')}
                            className={`flex-1 flex items-center justify-center gap-1 py-2 px-2 rounded-lg text-sm border transition-all ${
                              product.profitMode === 'FIXED'
                                ? 'bg-white border-pink-400 text-pink-600 shadow-sm ring-1 ring-pink-400'
                                : 'bg-white/50 border-transparent text-gray-500 hover:bg-white'
                            }`}
                          >
                            <Plus className="w-3 h-3" /> 加利潤
                          </button>
                        </div>
                      </div>

                      {/* Source Row */}
                      <div className="mb-4">
                        <label className="block text-xs font-bold text-gray-500 uppercase tracking-wide mb-2">
                          2. 來源 / 匯率
                        </label>
                        <div className="flex gap-1">
                          <button
                            onClick={() => handleCountrySelect(product.id, 'JP')}
                            className={`flex-1 py-2 rounded-lg text-sm border transition-all ${
                              product.country === 'JP' 
                                ? 'bg-pink-100 border-pink-300 text-pink-700 font-medium' 
                                : 'bg-white border-gray-200 text-gray-600 hover:bg-gray-50'
                            }`}
                          >
                            🇯🇵 日本
                          </button>
                          <button
                            onClick={() => handleCountrySelect(product.id, 'KR')}
                            className={`flex-1 py-2 rounded-lg text-sm border transition-all ${
                              product.country === 'KR' 
                                ? 'bg-pink-100 border-pink-300 text-pink-700 font-medium' 
                                : 'bg-white border-gray-200 text-gray-600 hover:bg-gray-50'
                            }`}
                          >
                            🇰🇷 韓國
                          </button>
                          <button
                            onClick={() => handleCountrySelect(product.id, 'OTHER')}
                            className={`flex-1 py-2 rounded-lg text-sm border transition-all ${
                              product.country === 'OTHER' 
                                ? 'bg-pink-100 border-pink-300 text-pink-700 font-medium' 
                                : 'bg-white border-gray-200 text-gray-600 hover:bg-gray-50'
                            }`}
                          >
                            <Globe className="w-3 h-3" /> 其他
                          </button>
                        </div>
                      </div>

                      {/* Inputs */}
                      <div className="grid grid-cols-2 gap-4">
                        <Input 
                          label="外幣原價" 
                          name="originalPrice" 
                          type="number" 
                          placeholder="0"
                          value={product.originalPrice || ''} 
                          onChange={(e) => updateProduct(product.id, 'originalPrice', Number(e.target.value))} 
                        />
                        
                        <div className="relative">
                          <Input 
                            label={product.profitMode === 'RATE' ? "賣出匯率 (含利潤)" : "成本匯率"}
                            name="exchangeRate" 
                            type="number" 
                            step="0.001" 
                            placeholder="0.000"
                            value={product.exchangeRate || ''} 
                            onChange={(e) => updateProduct(product.id, 'exchangeRate', Number(e.target.value))} 
                          />
                        </div>

                        {product.profitMode === 'FIXED' && (
                          <div className="col-span-2 animate-in fade-in zoom-in-95 duration-200">
                             <Input 
                              label="加上固定利潤 (台幣)" 
                              name="profitMargin" 
                              type="number" 
                              placeholder="0"
                              value={product.profitMargin || ''} 
                              onChange={(e) => updateProduct(product.id, 'profitMargin', Number(e.target.value))} 
                            />
                          </div>
                        )}
                      </div>
                      
                      {/* Price Formula Hint */}
                      <div className="mt-3 text-xs text-gray-500 bg-white/50 p-2 rounded border border-pink-100">
                        {product.profitMode === 'RATE' ? (
                          <span>ℹ️ 公式：外幣 {product.originalPrice || 0} × 匯率 {product.exchangeRate} = 售價</span>
                        ) : (
                          <span>ℹ️ 公式：(外幣 {product.originalPrice || 0} × 匯率 {product.exchangeRate}) + 利潤 {product.profitMargin || 0} = 售價</span>
                        )}
                      </div>
                    </div>

                    {/* Specs Section */}
                    <div className="bg-white rounded-xl">
                      <label className="block text-xs font-bold text-gray-500 uppercase tracking-wide mb-3">
                        規格與款式 (點擊標籤新增)
                      </label>
                      
                      {/* Main Category Toggles */}
                      <div className="flex flex-wrap gap-2 mb-4">
                        {specGroups.map((spec) => {
                          const isActive = product[spec.boolKey];
                          return (
                            <button
                              key={spec.key}
                              onClick={() => updateProduct(product.id, spec.boolKey, !isActive)}
                              className={`
                                flex items-center gap-2 px-4 py-2 rounded-full text-sm font-bold transition-all duration-200 border shadow-sm active:scale-95
                                ${isActive 
                                  ? 'bg-pink-500 border-pink-500 text-white transform scale-105 shadow-md ring-2 ring-pink-200 ring-offset-1' 
                                  : 'bg-white border-gray-200 text-gray-500 hover:bg-pink-50 hover:border-pink-200'
                                }
                              `}
                            >
                              {React.cloneElement(spec.icon as React.ReactElement<{ className?: string }>, { 
                                className: `w-4 h-4 ${isActive ? 'text-white' : 'text-gray-400'}` 
                              })}
                              {spec.label}
                            </button>
                          );
                        })}
                      </div>

                      {/* Active Inputs Areas */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        {specGroups.map((spec) => {
                          const isActive = product[spec.boolKey];
                          if (!isActive) return null;
                          
                          const currentValue = String(product[spec.key] || '');
                          const currentParts = currentValue.split(',').map(s => s.trim());

                          return (
                            <div key={spec.key} className="animate-in fade-in slide-in-from-top-2 duration-300 p-4 border border-pink-100 rounded-xl bg-pink-50/50">
                               <div className="flex items-center gap-2 mb-3 text-pink-700 font-medium text-sm">
                                  {spec.icon}
                                  {spec.label}內容
                               </div>

                               {/* Shortcuts (Chips) */}
                               {spec.options.length > 0 && (
                                 <div className="flex flex-wrap gap-1.5 mb-3">
                                   {spec.options.map(opt => {
                                     const isSelected = currentParts.includes(opt);
                                     return (
                                       <button
                                         key={opt}
                                         onClick={() => handleShortcutClick(product.id, spec.key, opt)}
                                         className={`
                                           px-2.5 py-1 text-xs rounded-md border transition-all
                                           ${isSelected 
                                             ? 'bg-pink-500 border-pink-500 text-white shadow-sm' 
                                             : 'bg-white border-gray-200 text-gray-600 hover:bg-white/80'
                                           }
                                         `}
                                       >
                                         {opt}
                                       </button>
                                     );
                                   })}
                                 </div>
                               )}

                               {/* Input Field */}
                               <div className="relative">
                                  <input 
                                    className="w-full px-3 py-2 bg-white border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-pink-500 focus:border-transparent text-sm"
                                    placeholder={spec.placeholder}
                                    value={product[spec.key] || ''} 
                                    onChange={(e) => updateProduct(product.id, spec.key, e.target.value)} 
                                  />
                                  <span className="absolute right-2 top-2 text-xs text-gray-400 pointer-events-none">
                                    {spec.key === 'colors' ? '輸入' : '自行輸入'}
                                  </span>
                               </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <Input 
                      label="商品描述 / 特色 (選填)" 
                      name="description" 
                      isTextArea 
                      placeholder="輸入商品賣點..." 
                      value={product.description} 
                      onChange={(e) => updateProduct(product.id, 'description', e.target.value)} 
                    />
                  </div>

                  <div className="mt-6 pt-4 border-t border-pink-100 flex items-center justify-between">
                     <span className="text-sm font-medium text-gray-500">建議售價</span>
                     <span className="text-2xl font-bold text-pink-500">
                       ${calculatePrice(product).toLocaleString()}
                     </span>
                  </div>
                </div>
              );
            })}
            
            <div className="flex items-center justify-center mb-3">
               <label className="flex items-center gap-2 text-sm text-gray-500 hover:text-pink-600 cursor-pointer transition-colors bg-white px-3 py-1 rounded-full shadow-sm border border-gray-100 select-none">
                  <input 
                    type="checkbox" 
                    checked={autoInherit}
                    onChange={(e) => setAutoInherit(e.target.checked)}
                    className="rounded text-pink-600 focus:ring-pink-500 h-4 w-4 border-gray-300"
                  />
                  <span>新增時自動沿用上一項設定 (匯率/模式/規格)</span>
               </label>
            </div>

            <button 
              onClick={addProduct}
              className="w-full py-4 border-2 border-dashed border-pink-200 rounded-2xl flex flex-col items-center justify-center text-pink-400 hover:bg-pink-50 hover:border-pink-300 transition-all group"
            >
              <div className="bg-pink-100 p-2 rounded-full mb-2 group-hover:scale-110 transition-transform">
                <Plus className="w-6 h-6 text-pink-500" />
              </div>
              <span className="font-semibold">新增下一樣規格/商品 (自動代號)</span>
            </button>
          </div>

          {/* Right Column: Post Generator */}
          <div className="lg:col-span-5">
            <div className="bg-white rounded-2xl shadow-lg border border-pink-100 p-6 sticky top-24">
              <div className="flex items-center justify-between mb-6 border-b border-pink-100 pb-4">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-pink-500" />
                  <h2 className="text-lg font-bold text-gray-800">社群貼文生成器</h2>
                </div>
                <Button 
                  onClick={handleGeneratePost} 
                  isLoading={isGeneratingPost}
                  variant="secondary"
                >
                  生成貼文 ({products.length})
                </Button>
              </div>

              <div className="min-h-[500px] bg-[#FFFAFC] rounded-xl p-4 border border-pink-100 relative group">
                {generatedPost ? (
                  <textarea
                    className="w-full h-full min-h-[480px] bg-transparent border-none focus:ring-0 resize-none text-gray-700 font-mono text-sm whitespace-pre-wrap"
                    value={generatedPost}
                    onChange={(e) => setGeneratedPost(e.target.value)}
                  />
                ) : (
                  <div className="h-full min-h-[480px] flex items-center justify-center text-gray-400 text-sm text-center flex-col gap-2">
                    <Sparkles className="w-8 h-8 opacity-20 text-pink-500" />
                    <p>輸入完所有商品資訊後<br/>點擊「生成貼文」<br/>AI 將為您撰寫整合文案</p>
                  </div>
                )}
                
                {generatedPost && (
                  <button 
                    onClick={copyToClipboard}
                    className="absolute top-4 right-4 p-2 bg-white rounded-lg shadow-sm border border-gray-200 hover:bg-gray-50 transition-colors"
                    title="複製到剪貼簿"
                  >
                    {copied ? <CheckCheck className="w-4 h-4 text-green-500" /> : <Copy className="w-4 h-4 text-gray-600" />}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};

export default App;